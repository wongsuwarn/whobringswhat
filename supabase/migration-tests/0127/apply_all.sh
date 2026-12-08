#!/usr/bin/env bash
# apply_all.sh: build a THROWAWAY Postgres database up to the repo's migrations, apply 0127 v3.1, run test_0127.sql, then the two-session
# concurrency tests. Stops on the first error (set -e + psql ON_ERROR_STOP). Passed on a throwaway Postgres 17 on 14 Nov 2026 (184 checks,
# 253 with the UNDO round trip, 18 concurrency checks); see ../README.md. Adapted to the repo layout when it moved in: 0127 is read from
# supabase/migrations/, and the build-up step applies only the migrations numbered below 0127.
#
# Usage (a disposable Postgres with an EMPTY database you are the superuser of, provisioned as ../README.md says):
#   export WBW_THROWAWAY_DB_URL=postgresql://postgres:<password>@127.0.0.1:<port>/wbw_throwaway
#   export WBW_THROWAWAY_DB=yes            # you promise this is a disposable database
#   export WBW_THROWAWAY_TOKEN_FILE="$(mktemp)"   # private per-run file (mode 600); pass the same one to ../0128/run_after_0127.sh
#   bash supabase/migration-tests/0127/apply_all.sh [path-to-repo]   # default: this checkout (read only)
# psql is bound to WBW_THROWAWAY_DB_URL only: every PG* variable is cleared first (../throwaway_guard.sh).
# Optional: WBW_SKIP_UNDO=1 skips the UNDO round trip at the end of test_0127.sql; WBW_SKIP_CONCURRENCY=1 skips the two-session tests.
#
# What it does, in order: refuses any target not provisioned as disposable (../throwaway_guard.sh) and non-empty databases; marks the
# database as initialized by this runner (a random token in wbw_migration_tests.initialized_by, also written to this run's private
# token file, WBW_THROWAWAY_TOKEN_FILE, which ../0128/run_after_0127.sh checks); supabase_shim.sql; every supabase/migrations/*.sql in
# name order, each in its own transaction (psql -1; ASSUMPTION: this mirrors how `supabase db push` applies a file); the pre-0127
# fingerprints (t0127_fp.pre: every function in schema public and invite_code_attempts; t0127_fp.pre_focus: the named properties of
# invite_code_attempts (relrowsecurity, relforcerowsecurity, relacl, attacl, policies, owner) and of the three replaced functions and the
# two helpers (proacl, owner, prosecdef, proconfig, md5(prosrc), ...)); then the TRANSACTION TESTS (X1-X3: 0127 with an injected failure at the end inside one transaction, which must change
# nothing; 0127 with an injected failure midway and NO transaction, which leaves a half-applied state; the UNDO file applied to that
# half-applied state, which must restore BOTH fingerprints exactly); 0127 v3.1 (psql -1); test_0127.sql with the UNDO round trip (which
# also runs the differential tests against v3's join body, the same-string restoration test, the plan inspection and the property-by-
# property fingerprint comparisons); and the CONCURRENCY TESTS C0-C3 (two background psql sessions per test, released together by a
# lock-table barrier). The rotation/join race is NOT run by this script: it is a manual two-session procedure (TEST-PLAN.md section D),
# because it needs one session to sit inside an open transaction while another commits, and a blocked worker would hang the runner.
# Never touches the repo, never uses the network.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${1:-$(cd "$HERE/../../.." && pwd)}"
MIGDIR="$REPO/supabase/migrations"
MIG="$MIGDIR/0127_join_via_code_needs_recent_resolve.sql"
UNDO="$HERE/0127_UNDO_DO_NOT_APPLY_UNLESS_ROLLING_BACK.sql"
PSQL=()
WORK=""
LOG=""
CLOG=""
PASSES=0

die() { echo "apply_all.sh: $*" >&2; exit 2; }
pass() { PASSES=$((PASSES + 1)); echo "   PASS  $1  $2"; }
cleanup() { [ -n "$WORK" ] && rm -rf "$WORK"; [ -n "$LOG" ] && rm -f "$LOG"; [ -n "$CLOG" ] && rm -f "$CLOG"; return 0; }
trap cleanup EXIT

command -v psql >/dev/null 2>&1 || die "psql not found on PATH"
[ -d "$MIGDIR" ] || die "no migrations directory at $MIGDIR"
[ -f "$MIG" ] && [ -f "$UNDO" ] && [ -f "$HERE/test_0127.sql" ] || die "0127 (in $MIGDIR), its UNDO file or test_0127.sql (next to this script) is missing"
# shellcheck source=../throwaway_guard.sh
. "$HERE/../throwaway_guard.sh"
wbw_bind_throwaway
wbw_require_disposable
wbw_require_token_file
[ ! -s "$TOKEN_FILE" ] || die "WBW_THROWAWAY_TOKEN_FILE ($TOKEN_FILE) already holds a token: make a new one for each run (mktemp)"

# Must be empty: no public.trips yet, and never initialized by this runner before. An explicit 'f' is required: if the query cannot
# run, or answers anything else, this refuses (fails closed).
wbw_expect f "select to_regclass('public.trips') is not null or to_regnamespace('wbw_migration_tests') is not null" \
  "the target database must be empty (no public.trips and no wbw_migration_tests): provision a new empty one"

# Mark this database as initialized by this runner, before any other write. 0128/run_after_0127.sh refuses to write unless the token in
# this run's token file matches the row here.
TOKEN="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
[[ "$TOKEN" =~ ^[0-9a-f]{32}$ ]] || die "could not make a random token"
"${PSQL[@]}" -c "create schema wbw_migration_tests; create table wbw_migration_tests.initialized_by (runner text not null, token text not null, at timestamptz not null default now()); insert into wbw_migration_tests.initialized_by (runner, token) values ('0127/apply_all.sh', '$TOKEN');" >/dev/null
printf '%s\n' "$TOKEN" > "$TOKEN_FILE"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/wbw_0127.XXXXXX")"

echo "== shim"
"${PSQL[@]}" -f "$HERE/../supabase_shim.sql" >/dev/null

echo "== migrations below 0127 (each file in one transaction, in name order)"
count=0
# LC_ALL=C so 0001..0126 sort as plain text, as the Supabase CLI does (version prefix order). 0127 and later are skipped: this script
# applies 0127 itself, after taking the pre-0127 fingerprints.
for f in $(LC_ALL=C ls "$MIGDIR"/*.sql | LC_ALL=C sort); do
  [[ "$(basename "$f")" < "0127" ]] || continue
  echo "   apply $(basename "$f")"
  "${PSQL[@]}" -1 -f "$f" >/dev/null
  count=$((count + 1))
done
echo "   $count migration files applied"
[ "$count" -ge 126 ] || die "expected at least 126 migration files, found $count"

echo "== fingerprints of the database BEFORE 0127 (schema public functions, invite_code_attempts, and the focus set)"
"${PSQL[@]}" -v fp_pre=1 -f "$HERE/test_0127.sql" >/dev/null
# number of differences from BOTH pre-0127 fingerprints (the whole-schema one and the named-property focus one)
fp_diff() {
  "${PSQL[@]}" -At -c "select (select count(*) from (select 1 from t0127_fp.pre a full join t0127_fp.snapshot() b on a.k = b.k where a.v is distinct from b.v) d) + (select count(*) from (select 1 from t0127_fp.pre_focus a full join t0127_fp.focus() b on a.obj = b.obj and a.prop = b.prop where a.val is distinct from b.val) f)"
}
[ "$(fp_diff)" = "0" ] || die "a fingerprint differs from itself before 0127 was applied: something is wrong with the fingerprint"

echo "== transaction tests"
# X1: an injected failure at the END of the file, inside ONE transaction (psql -1): nothing may change.
cp "$MIG" "$WORK/broken_end.sql"
printf '\nselect 1/0; -- injected failure (apply_all.sh)\n' >> "$WORK/broken_end.sql"
if "${PSQL[@]}" -1 -f "$WORK/broken_end.sql" >/dev/null 2>&1; then die "X1: the copy with an injected failure unexpectedly succeeded"; fi
[ "$(fp_diff)" = "0" ] || die "X1 FAILED: a migration that fails at its last statement, inside one transaction, left changes behind"
pass X1 "0127 v3.1 with a failure injected at its end, run in ONE transaction: everything was rolled back (0 differences from both pre-0127 fingerprints)"
# X2: an injected failure MIDWAY (before step 4), NO transaction (what a non-transactional db push could do): a half-applied state.
awk '/^-- 4\. resolve_invite_code/ { print "select 1/0; -- injected failure (apply_all.sh)" } { print }' "$MIG" > "$WORK/broken_mid.sql"
if cmp -s "$MIG" "$WORK/broken_mid.sql"; then die "X2: the injection point '-- 4. resolve_invite_code' was not found in the migration"; fi
if "${PSQL[@]}" -f "$WORK/broken_mid.sql" >/dev/null 2>&1; then die "X2: the copy with a failure injected midway unexpectedly succeeded"; fi
half="$(fp_diff)"
[ "$half" != "0" ] || die "X2: expected a half-applied state after a failure midway without a transaction, found none"
echo "   INFO  X2  a failure midway with NO transaction leaves a half-applied state ($half differences from the fingerprint; expected: the three new columns and record_invite_code_attempt, while resolve_invite_code and join_trip_via_code keep their old bodies). This is what a non-transactional db push could do; the first statement is the only one that can fail for a known reason."
# X3: the UNDO file from that half-applied state.
"${PSQL[@]}" -1 -f "$UNDO" >/dev/null
[ "$(fp_diff)" = "0" ] || die "X3 FAILED: the UNDO file did not restore the pre-0127 fingerprint from a half-applied state"
pass X3 "the UNDO file, applied to that half-applied state, restored both pre-0127 fingerprints exactly (0 differences: table flags, ACLs, column ACLs, policies, owner; function bodies by hash, settings, ACLs, owners)"

echo "== 0127 v3.1"
"${PSQL[@]}" -1 -f "$MIG" >/dev/null

echo "== tests"
LOG="$(mktemp "${TMPDIR:-/tmp}/wbw_test_0127.XXXXXX")"
if [ "${WBW_SKIP_UNDO:-}" = "1" ]; then
  EXTRA=()
else
  EXTRA=(-v "undo_file=$UNDO" -v "mig_file=$MIG")
fi
set +e
"${PSQL[@]}" ${EXTRA[@]+"${EXTRA[@]}"} -f "$HERE/test_0127.sql" >"$LOG" 2>&1
rc=$?
set -e
cat "$LOG"
passes="$(grep -c 'PASS  ' "$LOG" || true)"
echo "== PASS lines in test_0127.sql: $passes"
if [ "$rc" -ne 0 ]; then
  echo "apply_all.sh: test_0127.sql FAILED (psql exit $rc); see the first FAIL/ERROR line above" >&2
  exit 1
fi
grep -q 'RESULT: ALL' "$LOG" || die "test script ended without its RESULT line"
if grep -q 'FAIL  ' "$LOG"; then die "a FAIL line is present"; fi
PASSES=$((PASSES + passes))

# ---------------------------------------------------------------------------------------------------------------------------------
# CONCURRENCY TESTS (two sessions at once). v3.1 is applied at this point (also after the UNDO round trip, which re-applies it).
# Design (REVIEW-PACK.md and TEST-PLAN.md section C describe it too):
#  * Every racing statement is one call of the real resolve_invite_code by the SAME account (same request.jwt.claim.sub) from two psql
#    sessions. The gate takes `select ... for update` on that account's row (0074 l.339), so the second call must wait for the first
#    one's transaction and then see its result. Nothing here replaces that lock; the tests only observe whether it is enough.
#  * Barrier: a coordinator session locks t0127.barrier in ACCESS EXCLUSIVE mode; each worker's first statement reads that table and so
#    blocks; the coordinator waits until pg_locks shows two waiters, then commits, which releases both workers together.
#  * C1 is DETERMINISTIC at nine failures and uses no sleeps: worker A keeps its transaction open after the tenth (last allowed) failed
#    guess by parking on an advisory lock; worker B starts only once A is parked; a coordinator sees (pg_blocking_pids) that B is blocked
#    by A before it lets A commit; then B must be throttled. C2 is a burst (30 autocommit guesses per worker, at nine
#    failures): in total exactly ONE may be checked. C3 is a burst at a WINDOW ROLLOVER (failed_attempts 10, window started 16 minutes
#    ago by hand): in total exactly TEN may be checked (one fresh window), not twenty. C2 and C3 depend on timing, so a pass shows no
#    race was found in that run, not that none exists; C1 is the one that cannot pass by luck.
#  * Workers run as the database superuser (a plain role would need grants on the t0127 tables); what is tested is the row lock inside
#    the security definer functions, which does not depend on the caller's role.
#  * Nothing can hang the run: every psql here has a server-side statement and lock timeout (120 s), every poll has a 5 s deadline, and
#    each race (workers + coordinator) has one shared 150 s deadline. At a deadline the processes still running are stopped (TERM, then
#    KILL) and reaped, their logs are printed, and the run fails.
# ---------------------------------------------------------------------------------------------------------------------------------
if [ "${WBW_SKIP_CONCURRENCY:-}" = "1" ]; then
  echo "== concurrency tests: skipped (WBW_SKIP_CONCURRENCY=1)"
else
  echo "== concurrency tests"
  CLOG="$(mktemp "${TMPDIR:-/tmp}/wbw_conc_0127.XXXXXX")"

  # run a SQL file as a verification step; its NOTICE lines (PASS ...) go to the concurrency log
  run_sql() { "${PSQL[@]}" -f "$1" >/dev/null 2>>"$CLOG"; }

  cat > "$WORK/fixtures.sql" <<'EOF'
\set VERBOSITY terse
set client_min_messages = notice;
-- three accounts, each put into its starting state through the REAL resolve function (the way a signed-in user would), then checked
do $$
declare i int; s text;
begin
  for i in 1..9 loop
    s := t0127.status(54, 'ZW0' || lpad(i::text, 2, '0'));
    if s is distinct from 'not_found' then raise exception 'FAIL  C0a  fixture guess % for account 54 returned %', i, s; end if;
    s := t0127.status(55, 'ZW0' || lpad(i::text, 2, '0'));
    if s is distinct from 'not_found' then raise exception 'FAIL  C0b  fixture guess % for account 55 returned %', i, s; end if;
  end loop;
  for i in 1..10 loop
    s := t0127.status(56, 'ZW0' || lpad(i::text, 2, '0'));
    if s is distinct from 'not_found' then raise exception 'FAIL  C0c  fixture guess % for account 56 returned %', i, s; end if;
  end loop;
  perform t0127.expect_eq(t0127.failed(54)::text, '9', 'C0a', 'account 54 starts C1 with exactly nine failed attempts');
  perform t0127.expect_eq(t0127.failed(55)::text, '9', 'C0b', 'account 55 starts C2 with exactly nine failed attempts');
  perform t0127.expect_eq(t0127.failed(56)::text, '10', 'C0c', 'account 56 starts C3 at the budget (ten failures)');
  -- the window rollover is set up BY HAND, as the test plan says: the window began 16 minutes ago (the window is 15 minutes)
  update public.invite_code_attempts set window_started_at = now() - interval '16 minutes' where user_id = t0127.uid(56);
  perform t0127.expect((select window_started_at < now() - interval '15 minutes' and lifetime_failures = 10
                        from public.invite_code_attempts where user_id = t0127.uid(56)),
                       'C0d', 'account 56: window_started_at set back 16 minutes by hand, lifetime_failures 10 (so the window is 15 minutes)');
end
$$;
EOF
  run_sql "$WORK/fixtures.sql" || { cat "$CLOG" >&2; die "concurrency fixtures failed"; }

  cat > "$WORK/coord.sql" <<'EOF'
set statement_timeout = '120s';
set lock_timeout = '120s';
begin;
lock table t0127.barrier in access exclusive mode;
do $$
declare n int; t0 timestamptz := clock_timestamp();
begin
  loop
    select count(*) into n from pg_locks where locktype = 'relation' and relation = 't0127.barrier'::regclass and not granted;
    exit when n >= 2 or clock_timestamp() - t0 > interval '60 seconds';
    perform pg_sleep(0.05);
  end loop;
  if n < 2 then raise exception 'barrier: only % of 2 workers arrived within 60 seconds', n; end if;
end
$$;
commit;
EOF

  # worker preamble: sign in as account $1 (a number), then wait at the barrier
  worker_head() {
    echo "$LIMITS_SQL"
    printf "select set_config('request.jwt.claim.sub', t0127.uid(%s)::text, false);\n" "$1"
    printf "select set_config('request.jwt.claims', '', false);\n"
    printf "select count(*) from t0127.barrier;\n"
  }
  # a burst worker: $1 account, $2 tag, $3 worker letter, $4 wrong-code prefix, 30 autocommit guesses (each its own transaction)
  burst_worker() {
    local i
    worker_head "$1"
    for ((i = 1; i <= 30; i++)); do
      printf "insert into t0127.race_log (tag, worker, n, status) select '%s', '%s', %d, public.resolve_invite_code('%s%02d')->>'status';\n" "$2" "$3" "$i" "$4" "$i"
    done
  }

  # ---- bounded subprocesses. Every psql the concurrency tests start has two limits:
  #   * server side, set at the top of its SQL (LIMITS_SQL): a stuck statement or lock wait gives up, so its backend releases its locks;
  #   * client side, enforced here: one shared deadline per race (JOB_SECONDS) and one per poll (POLL_SECONDS). A psql still running at
  #     its deadline (connecting, waiting, reading, anything) is stopped (TERM, then KILL) and reaped, so nothing can stall the job.
  #     Each one writes to its own log in $WORK, and the failure paths print those logs before dying.
  LIMITS_SQL="set statement_timeout = '120s'; set lock_timeout = '120s';"
  POLL_SECONDS=5
  JOB_SECONDS=150   # longer than every wait inside a race (60 s), shorter than nothing else

  # stop_jobs <pid>...: TERM, KILL whatever is left after about 2 s, then reap all of them. Never fails.
  stop_jobs() {
    [ "$#" -gt 0 ] || return 0
    local i p alive
    kill -TERM "$@" 2>/dev/null || true
    for ((i = 0; i < 20; i++)); do
      alive=0
      for p in "$@"; do if kill -0 "$p" 2>/dev/null; then alive=1; fi; done
      [ "$alive" -eq 1 ] || break
      sleep 0.1 2>/dev/null || sleep 1
    done
    kill -KILL "$@" 2>/dev/null || true
    for p in "$@"; do wait "$p" 2>/dev/null || true; done
    return 0
  }

  # wait_jobs <seconds> <pid>...: waits for all of them against ONE deadline. Returns 0 if every one exited 0, 1 if any failed, and
  # 124 if the deadline passed first, in which case every one still running has been stopped and reaped.
  wait_jobs() {
    local secs="$1" p alive rc=0
    shift
    local deadline=$((SECONDS + secs))
    while :; do
      alive=0
      for p in "$@"; do if kill -0 "$p" 2>/dev/null; then alive=1; fi; done
      [ "$alive" -eq 1 ] || break
      if [ "$SECONDS" -ge "$deadline" ]; then
        stop_jobs "$@"
        return 124
      fi
      sleep 0.2 2>/dev/null || sleep 1
    done
    for p in "$@"; do wait "$p" || rc=1; done
    return "$rc"
  }

  # poll_sql <sql>: one read, bounded on both sides by POLL_SECONDS; prints the answer. Fails if psql fails or runs out of time.
  poll_sql() {
    local out p rc=0
    out="$(mktemp "$WORK/poll.XXXXXX")" || return 1
    "${PSQL[@]}" -At -c "set statement_timeout = '${POLL_SECONDS}s'" -c "$1" >"$out" 2>/dev/null &
    p=$!
    wait_jobs "$POLL_SECONDS" "$p" || rc=1
    if [ "$rc" -eq 0 ]; then cat "$out"; fi
    rm -f "$out"
    return "$rc"
  }

  # wait_for <sql>: polls (bounded, about 60 s in all) until <sql> returns exactly t. Returns 1 otherwise, including when every poll
  # fails or times out, so the caller refuses (fails closed).
  wait_for() {
    local sql="$1" got="" deadline=$((SECONDS + 60))
    while [ "$SECONDS" -lt "$deadline" ]; do
      got="$(poll_sql "$sql")" || got=""
      [ "$got" = "t" ] && return 0
      sleep 0.1 2>/dev/null || sleep 1
    done
    return 1
  }

  # show_logs <tag>: every log of that race, for a failure message.
  show_logs() {
    local f
    for f in "$WORK/$1".*.out; do
      if [ -f "$f" ]; then echo "--- $f" >&2; cat "$f" >&2; fi
    done
  }

  # run_race <tag> <worker A sql> <worker B sql>: coordinator first, workers once the barrier lock is held, then all three within
  # JOB_SECONDS. Any failure or timeout stops whatever is still running, prints the logs and dies.
  run_race() {
    local tag="$1" wa="$2" wb="$3" rc=0 pa pb pc
    "${PSQL[@]}" -f "$WORK/coord.sql" >"$WORK/$tag.coord.out" 2>&1 &
    pc=$!
    if ! wait_for "select count(*) = 1 from pg_locks where locktype = 'relation' and relation = 't0127.barrier'::regclass and mode = 'AccessExclusiveLock' and granted"; then
      stop_jobs "$pc"
      show_logs "$tag"
      die "$tag: the coordinator did not take the barrier lock within 60 s"
    fi
    "${PSQL[@]}" -f "$wa" >"$WORK/$tag.A.out" 2>&1 &
    pa=$!
    "${PSQL[@]}" -f "$wb" >"$WORK/$tag.B.out" 2>&1 &
    pb=$!
    wait_jobs "$JOB_SECONDS" "$pa" "$pb" "$pc" || rc=$?
    if [ "$rc" -ne 0 ]; then
      show_logs "$tag"
      if [ "$rc" -eq 124 ]; then die "$tag: not finished within $JOB_SECONDS s; stopped the workers and the coordinator (logs above)"; fi
      die "$tag: a worker or the coordinator failed"
    fi
  }

  # ---- C1: deterministic overlap at nine failures. No sleeps and no timing assertion: the script waits (bounded) for each state it
  # needs and the coordinator OBSERVES, from pg_locks, that B is blocked by A before A is allowed to commit.
  #   1. the C1 coordinator takes advisory lock C1_KEY (session level) and waits, up to 60 s, for: A parked on C1_KEY, and B's backend
  #      blocked by A's (pg_blocking_pids). It records that observation in race_log, then releases C1_KEY.
  #   2. A: begin; its guess (the tenth failure; the gate's row lock on account 54 is now held until A commits); then it parks on C1_KEY
  #      inside that same transaction; once released, commit.
  #   3. B starts only once A is parked (the script polls, bounded); its guess has to wait for A's row lock, and once A commits it must
  #      see A's tenth failure and be throttled.
  C1_KEY=271127
  {
    echo "set application_name = 'wbw_c1_coord';"
    echo "$LIMITS_SQL"
    echo "select pg_advisory_lock($C1_KEY);"
    cat <<'EOF'
do $$
declare
  t0 timestamptz := clock_timestamp();
  a_pid int;
  b_pid int;
  seen boolean := false;
begin
  loop
    perform pg_stat_clear_snapshot();
    select pid into a_pid from pg_stat_activity where application_name = 'wbw_c1_a';
    select pid into b_pid from pg_stat_activity where application_name = 'wbw_c1_b';
    seen := a_pid is not null and b_pid is not null
            and exists (select 1 from pg_locks where pid = a_pid and locktype = 'advisory' and not granted)
            and a_pid = any (pg_blocking_pids(b_pid));
    exit when seen or clock_timestamp() - t0 > interval '60 seconds';
    perform pg_sleep(0.05);
  end loop;
  if not seen then
    raise exception 'C1 coordinator: within 60 seconds, did not see A parked with B blocked by A (A pid %, B pid %)', a_pid, b_pid;
  end if;
  insert into t0127.race_log (tag, worker, n, status) values ('C1', 'B', -1, 'blocked_by_A');
end
$$;
EOF
    echo "select pg_advisory_unlock($C1_KEY);"
  } > "$WORK/c1_coord.sql"
  { echo "set application_name = 'wbw_c1_a';"
    echo "$LIMITS_SQL"
    printf "select set_config('request.jwt.claim.sub', t0127.uid(%s)::text, false);\n" 54
    printf "select set_config('request.jwt.claims', '', false);\n"
    echo "begin;"
    echo "insert into t0127.race_log (tag, worker, n, status) select 'C1', 'A', 1, public.resolve_invite_code('ZZ001')->>'status';"
    echo "select pg_advisory_lock($C1_KEY);"
    echo "commit;"
    echo "select pg_advisory_unlock($C1_KEY);"
  } > "$WORK/c1_a.sql"
  { echo "set application_name = 'wbw_c1_b';"
    echo "$LIMITS_SQL"
    printf "select set_config('request.jwt.claim.sub', t0127.uid(%s)::text, false);\n" 54
    printf "select set_config('request.jwt.claims', '', false);\n"
    echo "insert into t0127.race_log (tag, worker, n, status) select 'C1', 'B', 1, public.resolve_invite_code('ZZ002')->>'status';"
  } > "$WORK/c1_b.sql"

  # c1_fail <why>: stop and reap whichever C1 processes were started, print their logs, die.
  c1_fail() {
    local p pids=""
    for p in "$pc1" "$pa1" "$pb1"; do if [ -n "$p" ]; then pids="$pids $p"; fi; done
    # shellcheck disable=SC2086  # pids is a list of numbers
    stop_jobs $pids
    show_logs C1
    die "C1: $1"
  }
  pc1="" pa1="" pb1=""
  "${PSQL[@]}" -f "$WORK/c1_coord.sql" >"$WORK/C1.coord.out" 2>&1 &
  pc1=$!
  wait_for \
    "select exists (select 1 from pg_locks l join pg_stat_activity a using (pid) where a.application_name = 'wbw_c1_coord' and l.locktype = 'advisory' and l.objid = $C1_KEY and l.granted)" \
    || c1_fail "the coordinator did not take advisory lock $C1_KEY within 60 s"
  "${PSQL[@]}" -f "$WORK/c1_a.sql" >"$WORK/C1.A.out" 2>&1 &
  pa1=$!
  wait_for \
    "select exists (select 1 from pg_locks l join pg_stat_activity a using (pid) where a.application_name = 'wbw_c1_a' and l.locktype = 'advisory' and l.objid = $C1_KEY and not l.granted)" \
    || c1_fail "A did not make its guess and park inside its transaction within 60 s"
  "${PSQL[@]}" -f "$WORK/c1_b.sql" >"$WORK/C1.B.out" 2>&1 &
  pb1=$!
  rc=0
  wait_jobs "$JOB_SECONDS" "$pa1" "$pb1" "$pc1" || rc=$?
  if [ "$rc" -eq 124 ]; then pc1="" pa1="" pb1=""; c1_fail "not finished within $JOB_SECONDS s; stopped A, B and the coordinator"; fi
  [ "$rc" -eq 0 ] || c1_fail "a worker or the coordinator failed"
  cat > "$WORK/c1_verify.sql" <<'EOF'
\set VERBOSITY terse
set client_min_messages = notice;
select t0127.expect_eq((select status from t0127.race_log where tag = 'C1' and worker = 'A' and n = 1), 'not_found', 'C1a',
  'two sessions, one account, nine failures: A (first in) made the tenth, last allowed, failed guess and it was checked');
select t0127.expect_eq((select status from t0127.race_log where tag = 'C1' and worker = 'B' and n = 1), 'throttled', 'C1b',
  'B, whose call started while A''s transaction was open, was throttled, not checked');
select t0127.expect_eq((select count(*) from t0127.race_log where tag = 'C1' and worker = 'B' and n = -1 and status = 'blocked_by_A')::text, '1', 'C1c',
  'B''s call was seen BLOCKED BY A''s backend (pg_blocking_pids) while A''s transaction was still open: it waited for the gate''s row lock, it did not run past it');
select t0127.expect_eq(t0127.failed(54)::text, '10', 'C1d', 'failed_attempts is 10, not 11: the budget was not exceeded');
select t0127.expect((select lifetime_failures = 10 from public.invite_code_attempts where user_id = t0127.uid(54)), 'C1e', 'lifetime_failures is 10: exactly one failure was recorded by the race');
EOF
  run_sql "$WORK/c1_verify.sql" || { cat "$CLOG" >&2; die "C1 verification failed"; }

  # ---- C2: burst at nine failures
  burst_worker 55 C2 A ZZ0 > "$WORK/c2_a.sql"
  burst_worker 55 C2 B ZY0 > "$WORK/c2_b.sql"
  run_race C2 "$WORK/c2_a.sql" "$WORK/c2_b.sql"
  cat > "$WORK/c2_verify.sql" <<'EOF'
\set VERBOSITY terse
set client_min_messages = notice;
select t0127.expect_eq((select count(*) from t0127.race_log where tag = 'C2')::text, '60', 'C2a', 'both workers made all 30 calls (60 in total)');
select t0127.expect_eq((select count(*) from t0127.race_log where tag = 'C2' and status = 'not_found')::text, '1', 'C2b',
  'burst at nine failures, two sessions: in total exactly ONE guess was checked');
select t0127.expect_eq((select count(*) from t0127.race_log where tag = 'C2' and status = 'throttled')::text, '59', 'C2c', 'and 59 were throttled');
select t0127.expect_eq(t0127.failed(55)::text, '10', 'C2d', 'failed_attempts is 10 at the end');
EOF
  run_sql "$WORK/c2_verify.sql" || { cat "$CLOG" >&2; die "C2 verification failed"; }

  # ---- C3: burst at a window rollover (window began 16 minutes ago, ten failures on the books)
  burst_worker 56 C3 A ZZ0 > "$WORK/c3_a.sql"
  burst_worker 56 C3 B ZY0 > "$WORK/c3_b.sql"
  run_race C3 "$WORK/c3_a.sql" "$WORK/c3_b.sql"
  cat > "$WORK/c3_verify.sql" <<'EOF'
\set VERBOSITY terse
set client_min_messages = notice;
select t0127.expect_eq((select count(*) from t0127.race_log where tag = 'C3')::text, '60', 'C3a', 'both workers made all 30 calls (60 in total)');
select t0127.expect_eq((select count(*) from t0127.race_log where tag = 'C3' and status = 'not_found')::text, '10', 'C3b',
  'burst at a window rollover, two sessions: exactly TEN guesses were checked, one fresh window of ten, not two (the reset happened once)');
select t0127.expect_eq((select count(*) from t0127.race_log where tag = 'C3' and status = 'throttled')::text, '50', 'C3c', 'and 50 were throttled');
select t0127.expect_eq(t0127.failed(56)::text, '10', 'C3d', 'failed_attempts is 10 at the end');
select t0127.expect((select window_started_at > now() - interval '5 minutes' and lifetime_failures = 20 from public.invite_code_attempts where user_id = t0127.uid(56)),
  'C3e', 'the window start moved to now (the rollover happened) and lifetime_failures is 20 (10 before + 10 in the new window)');
do $$
declare n int;
begin
  select count(*) into n from t0127.results where id like 'C%';
  raise notice 'RESULT: ALL % CONCURRENCY CHECKS PASSED', n;
end
$$;
EOF
  run_sql "$WORK/c3_verify.sql" || { cat "$CLOG" >&2; die "C3 verification failed"; }
  cat "$CLOG"
  cpasses="$(grep -c 'PASS  ' "$CLOG" || true)"
  echo "== PASS lines in the concurrency tests: $cpasses"
  grep -q 'RESULT: ALL' "$CLOG" || die "the concurrency tests ended without their RESULT line"
  if grep -q 'FAIL  ' "$CLOG"; then die "a FAIL line is present in the concurrency tests"; fi
  PASSES=$((PASSES + cpasses))
fi

echo "apply_all.sh: all done. $PASSES checks passed (X1, X3 and the test script and, unless skipped, the concurrency tests)."
echo "NOT run by this script: the rotation/join race (TEST-PLAN.md section D, two psql sessions by hand) and the optional auto_explain check of the live join (section E)."
