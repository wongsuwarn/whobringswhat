# TEST-PLAN: 0127 v3.1 (Who Brings What, BLOCK 1)

STATUS: written, **never run**. The author had no Postgres in the session (and no network). Nothing here has touched any database.
v3.1 changes one function body (the join: two statements and a PL/pgSQL comparison, so the code sent is in no query) and extends the tests:
the differential test against v3's join body (D1-D10), the same-string restoration test (T15), the plan inspection (P1-P5, section E), the
property-by-property fingerprints (A3, U6.f.n, U7), and a manual rotation/join race procedure (section D). None of it has been run.
`static_check.py` (Python, no database) HAS been run: see `STATIC-CHECK.txt`. `bash -n apply_all.sh` (syntax only) was run and passed
(bash 3.2.57). Everything below the line "Assumptions" is what the first real run must confirm. A passing run would show the SQL does what
the tests say on a stand-in for Supabase; it would not show anything about the live project (see "After applying").

## Files
| File | What it is |
|---|---|
| `0127_join_via_code_needs_recent_resolve.sql` | the v3.1 migration (not applied by anyone) |
| `0127_UNDO_DO_NOT_APPLY_UNLESS_ROLLING_BACK.sql` | restores the three previous function bodies (the repo's, byte for byte), drops the three columns |
| `static_check.py` / `STATIC-CHECK.txt` | no-database proof: unchanged parts equal the repo byte for byte; the undo equals the repo; statement kinds; the binding as rules on the SQL text; the join PARSED: the code sent is in no statement that has a FROM; v3.1 differs from v3 only in the intended lines; the quotes in the pack and brief equal the repo |
| `supabase_shim.sql` | roles, `auth`, `extensions`, `storage`, `realtime`, default privileges: a stand-in for Supabase on plain Postgres |
| `apply_all.sh` | binds psql to `WBW_THROWAWAY_DB_URL` only and refuses any database not provisioned as disposable (`../throwaway_guard.sh`); writes its token; shim; `supabase/migrations/*.sql` in order; the pre-0127 fingerprints (whole schema, and the named-property focus set); the transaction tests X1-X3; 0127 v3.1; `test_0127.sql` (+ UNDO round trip); the concurrency tests C0-C3. Not the race (section D, manual) |
| `test_0127.sql` | the assertions; one `PASS  <id>  <what>` line per check; first failure stops the run. Also `-v fp_pre=1` = take the pre-0127 fingerprints and quit. Contains a test-only copy of v3's join body (`t0127.join_v3`) for the differential tests |
| `REVIEW-PACK.md`, `SO-BRIEF-WBW-0127-V3-1.txt`, `SECURITY-DELTA.txt`, `LIMITS.md` | for reviewers without repo access (full pack; compact brief; what changed for Security; the accepted limits in full) |

## How to run (later, when the owner has chosen the database route; a user-space Postgres, installed then)
1. Create an EMPTY database, for example `wbw_throwaway`, in a disposable Postgres of version 15 or newer (assumption 1), and mark it as
   `../README.md` "Running" says (`comment on database wbw_throwaway is 'wbw-disposable-migration-tests'`).
2. `export WBW_THROWAWAY_DB_URL=postgresql://<superuser>:<password>@127.0.0.1:<port>/wbw_throwaway WBW_THROWAWAY_DB=yes WBW_THROWAWAY_TOKEN_FILE="$(mktemp)"` (PG* variables are ignored; a new token file for each run, the same one for `../0128/run_after_0127.sh`)
3. `bash apply_all.sh [/path/to/repo]` (read-only use of the repo; the default is the local read-only clone named in the script). `WBW_SKIP_UNDO=1` skips the UNDO round trip; `WBW_SKIP_CONCURRENCY=1` skips the two-session tests.
4. Expected end: `RESULT: ALL <n> CHECKS PASSED (main run, v3.1 applied)`, then `RESULT: ALL <n> CHECKS PASSED (including the UNDO round trip)`, then
   `RESULT: ALL <n> CONCURRENCY CHECKS PASSED`, and `all done. <n> checks passed`. v3's static counts (138, 156, 18, 176) no longer apply: v3.1 adds
   checks, and the property-by-property fingerprint comparison (U6.f.n) emits one PASS line per property, so the number depends on the fingerprint. The
   script's own numbers are the truth; the author did not run it and gives no figure.
5. Any `ERROR` or `FAIL  <id>` stops the run with a non-zero exit. Send the whole output back.

## What each check covers
| Ids | Check | Maps to |
|---|---|---|
| T1a-d | A resolves, then joins: normal flow works, A is a member; the resolve stored trip, code and time on A's row | normal flow |
| T2a-b | B never resolved, calls `join_trip_via_code` directly with the RIGHT code: `invalid invite code` (P0001), not a member | the hole |
| T3a-c | B resolves then joins: joined | normal flow |
| T4a-c | wrong code by direct join: same text and SQLSTATE; right-code-without-resolve and wrong-code are byte-identical; resolve with a wrong code still returns `not_found` | error text unchanged |
| T5a-g | 24-hour expiry: 25 h after the resolve is refused (same text), reload and join works; 23 h is still allowed | 24-hour rule |
| T6a-i | THE RESET EXPLOIT: 9 wrong guesses (counted), resolve own valid code (still 9: not reset), 9 more wrong guesses: exactly one more is checked, eight are `throttled`; a throttled account holding one valid code cannot join another trip by direct join | review finding 1 |
| T7a-e | the existing window reset still works: 16 minutes later the budget is back; at 50 lifetime failures the window is 1 hour | window rollover, sequential |
| T8a-d | documented limit: a second resolve overwrites the remembered trip (older tab fails until reload) | accepted limit |
| T9a-b | signed out: `not authenticated`, unchanged | error text unchanged |
| T10a-j | resolve JSON keys unchanged; owner resolve returns `already_member` true and `preview` null; normalisation (lower case, spaces, dash) unchanged, and the STORED code is the normalised one; NULL and empty code refused with the same text | behaviour unchanged; Second Opinion: store the normalised code |
| T11a-d | structure: in the join (comments stripped) the code sent is in NO select, never meets `trips.invite_code`, and occurs twice (its declaration and one PL/pgSQL comparison with the stored value); the `failed_attempts = 0` reset is gone; three functions security definer with `search_path = public, pg_temp`; owned by the table owner | review findings; v3.1 (A) |
| T11e-h | step 1 and step 3 of the join are exactly the two specified statements (the only two with a FROM); the early exit is a PL/pgSQL IF; both refusals raise the same text; signature and return type kept | v3.1 (A) |
| **T15a-i** | **SAME-STRING RESTORATION (documented limit): users 46 and 47 resolve trip three; the owner rotates with the real function (both refused: old code and new code); the trip's code is then forced back BY HAND to the identical string: user 46's remembered resolve works again and 46 is a member; user 47, whose resolve is 25 hours old, is still refused (the 24-hour bound); the fixture is restored** | **v3.1 (B)** |
| **D1a-D10c** | **DIFFERENTIAL against v3: the verbatim v3 join body (`t0127.join_v3`) and the real v3.1 function, same account and code, must give the same text and SQLSTATE, and the expected one: no row (D1), a row but no resolve (D2), stale 25 h (D3), another valid code and a wrong code (D4), rotated: old and new code (D5), cleared (D6), deleted trip (D7), null id / null code / null time in the remembered row (D8), another trip takes over the string (D9), a success typed with spaces, a dash and lower case, and the same returned row (D10)** | **v3.1: behaviour identical to v3 for every case** |
| **T12a-v** | **resolve -> the host rotates with the real `rotate_invite_code` -> 120 direct joins (old code, NEW code, new code in lower case, wrong code, 30 each): all give ONE result text; not a member; no charge; the remembered resolve unchanged; another trip taking over the old string does not work (trip id must match); the old code resolves as `not_found` (charged); re-resolving the new code through the throttle works and the join then succeeds. Also: clear then mint (old and new code both fail for the account that resolved the old one); the documented edge: the identical string set back within 24 h works again** | **Second Opinion's finding on v2** |
| **T13a-g** | **resolve -> join within 24 h still works when the code was NOT rotated: the owner reopens the invite box (mint returns the same code), resets the LINK (`rotate_share_token`), 23 h later a join typed with spaces and a dash works; a second submit is the same idempotent success; the remembered resolve is not used up** | requested test |
| **T14a-l** | **nine failures, a success, the tenth failure checked, the eleventh throttled; `window_started_at` set back 14 minutes (still throttled) and 16 minutes BY HAND (budget back: checked, `failed_attempts` 1); the window reset leaves the remembered resolve alone; `lifetime_failures` keeps counting; a join still works** | requested window rollover test |
| A1, A2a-c, **A3** | against the fingerprint taken before 0127: EXACTLY three functions in schema public differ (record, resolve, join); the only column differences are the three new columns; table flags, ACL, owner and policies are identical. **A3: the same, property by property (focus fingerprint): the only differences are md5(prosrc) and proconfig of the three replaced functions and the three new columns; proacl, owner, prosecdef, volatility, result and arguments of all five functions are identical** | "0127 touched nothing else" |
| G0a-g, G0c2-3 | catalog: RLS on; no policy; exactly 7 columns (4 from 0074 + the 3 new); the three new ones are plain nullable with no default; no table privilege, no column privilege, no ACL entry for anon, authenticated, PUBLIC (new columns included) | review finding 2 |
| F1a-b, F2a-b, F3 | EXECUTE: the two helpers closed to anon, authenticated, PUBLIC; `resolve_invite_code(text)` and `join_trip_via_code(text, uuid, text)` still executable by authenticated | review finding 2 |
| G1.1-14 | AS `authenticated`: each statement refused with 42501: UPDATE of each counter column and of each new column, INSERT, DELETE, TRUNCATE, SELECT, direct call of the record helper (true and false), direct call of the gate | trusted state |
| G2a-e | positive control AS `authenticated`: resolve and join work through the security definer path and write the counters and the three new columns | trusted state |
| G3.1-7 | AS `anon`: seven statements refused | trusted state |
| INFO F4-F7, TIMING | printed, not asserted: anon EXECUTE on the two entry points; service_role privileges; FORCE RLS flag; CREATE on schema public for anon, authenticated, PUBLIC (this throwaway only); one local timing sample (a sample, not a claim) | honest reporting |
| U1, U2a-U4, **U6, U6.f.1-n, U6.fa, U7**, U5a-j | UNDO round trip: columns gone; the old behaviour is back (a success resets `failed_attempts`; a direct join works), which shows T6c and T2a CAN fail; **U6: the whole-schema fingerprint equals the one taken before 0127 (function bodies by hash, settings, ACLs, owners, table flags, column ACLs, policies in full); U6.f.n: one PASS line per (object, property) for invite_code_attempts (relrowsecurity, relforcerowsecurity, relacl, owner, policies, attacl of each column) and for record_invite_code_attempt, resolve_invite_code, join_trip_via_code, invite_code_attempt_gate, join_trip_member_internal (proacl, owner, prosecdef, proconfig, md5(prosrc), volatility, result, arguments); U7: after re-applying, the same focus set equals the state right after the first apply**; then v3.1 is re-applied: columns back, the three functions again the only difference (U5g), and the rotation case holds again (U5h-j) | requested: undo byte for byte |
| **X1** | 0127 v3.1 with `select 1/0` injected at its END, run in one transaction (`psql -1`): the database is exactly as before (both fingerprints) | transactional behaviour |
| **X2 (info), X3** | a failure injected MIDWAY with no transaction leaves a half-applied state (what a non-transactional `db push` could do); the UNDO file applied to it restores the fingerprint exactly | transactional behaviour of migration and undo |
| **C0a-d, C1a-e, C2a-d, C3a-e** | concurrency, see section C | requested concurrency test |
| **P1-P5** | PLAN INSPECTION, see section E: EXPLAIN of step 1 and step 3, generic and custom plan; a control with v3's query shape | v3.1 (A, C) |
| **Race (manual)** | rotation/join race, two psql sessions by hand, both orders, see section D | v3.1 (B, C) |

## C. Concurrency at nine failures, and at a window rollover: what is tested, how, and how honest it is
**Which design:** the in-script design is written (`apply_all.sh`, after `test_0127.sql`): for each test two background `psql` sessions sign in as the SAME
account and call the real `resolve_invite_code`, released together by a barrier. A manual procedure (below) is also documented, as a fallback if the
in-script run cannot start (for example no `pg_locks` access) or if someone wants to watch the lock. **Neither has been run.**

**Why a race matters:** the gate takes `select ... for update` on the account's row (0074 l.339) and keeps the lock until the call's transaction ends. If that
holds, two calls from one account serialise: the second sees the first one's failure count. v3.1 does not touch the gate, so this is existing behaviour that
the earlier review could not check (it had no gate text): the tests only observe whether it is enough.

**Barrier:** a coordinator session locks `t0127.barrier` in ACCESS EXCLUSIVE mode; each worker's first statement reads that table, so it blocks; the coordinator
waits until `pg_locks` shows two waiting sessions, then commits, which releases both at once. The runner starts the workers only after it sees the lock held.

| Test | Fixture (through the real function) | Workers | Expected | Can it pass by luck? |
|---|---|---|---|---|
| C1 deterministic | account 54 at 9 failed attempts | A: `begin`, one wrong guess, then parks on an advisory lock inside its open transaction. B starts only once A is parked (polled, bounded): one wrong guess. A coordinator holds the advisory lock until it sees, in `pg_locks`, A parked and B blocked by A (`pg_blocking_pids`), records that, then lets A commit. No sleeps, no timing assertion | A `not_found` (the tenth failure, checked); B `throttled`, and B was observed blocked by A's backend while A's transaction was open (it waited for the gate's row lock); `failed_attempts` 10, `lifetime_failures` 10 | **No**: B's call starts while A holds the row lock, and the blocking is observed, not inferred from elapsed time |
| C2 burst | account 55 at 9 failed attempts | each worker 30 autocommit wrong guesses | in total exactly 1 `not_found` and 59 `throttled`; `failed_attempts` 10 | Yes (timing): a pass means no race was seen in this run |
| C3 window rollover | account 56 at 10 failures, `window_started_at` set back 16 minutes BY HAND | each worker 30 autocommit wrong guesses | in total exactly 10 `not_found` and 50 `throttled`: the reset happened once (a fresh window of ten, not two); `window_started_at` moved to now; `lifetime_failures` 20 | Yes (timing), as C2 |

The workers run as the database superuser (a plain role would need grants on the `t0127` tables); what is tested is the row lock inside the security definer
functions, which does not depend on the caller's role.

**Manual procedure (fallback), three terminals, same throwaway database after `apply_all.sh` has run with `WBW_SKIP_CONCURRENCY=1`:**
1. Terminal M: bring account 54 to nine failures: `select t0127.status(54, 'ZW0' || lpad(g::text, 2, '0')) from generate_series(1, 9) g;` then `select t0127.failed(54);` (expect 9).
2. Terminal A: `select set_config('request.jwt.claim.sub', t0127.uid(54)::text, false); begin; select public.resolve_invite_code('ZZ001');` (expect `not_found`; leave the transaction OPEN).
3. Terminal B: `select set_config('request.jwt.claim.sub', t0127.uid(54)::text, false); select public.resolve_invite_code('ZZ002');` It must HANG.
4. Terminal M: `select pid, wait_event_type, wait_event, left(query, 60) from pg_stat_activity where wait_event_type = 'Lock';` expect B's pid waiting on a tuple or transactionid lock.
5. Terminal A: `commit;`. Terminal B returns at once: expect `{"status":"throttled"}`. Terminal M: `select t0127.failed(54);` expect 10.
6. Window rollover: in M `update public.invite_code_attempts set window_started_at = now() - interval '16 minutes' where user_id = t0127.uid(54);` then repeat steps 2-5 with new wrong codes: A `begin` + guess returns `not_found` (new window, failed_attempts 1), B hangs, A `commit`, B returns `not_found` (failed_attempts 2); then A and B alternate until 10 failures in this window: the eleventh call is `throttled`. The reset must not happen a second time when B wakes.

## D. Rotation/join race: a manual two-psql-session procedure (NOT in apply_all.sh; not run)
**Why manual, not an in-script barrier.** The question is what happens when a join and a rotation overlap, in both orders. That needs one session to sit inside
an open transaction while the other session's statement either waits on a lock or does not. The waiting would be on a row lock taken by the membership insert
(if `trip_members.trip_id` has a foreign key to `trips`: assumed, not re-read in this job), a lock behaviour nobody has observed here. A background worker that
blocks would hang the runner unless it had timeouts and kill logic, and the expected result cannot be asserted in advance. The concurrency tests C1-C3 are
in-script because the lock they rely on is the repo's own `for update` in the gate. So this is a procedure that RECORDS what happens; the acceptance rule is below.
Setup: the same throwaway database after `apply_all.sh` (the `t0127` schema and the seed stay), two `psql` windows R and J as the same superuser, plus an optional third, M.
In every window run `set lock_timeout = '20s';` first, so a surprise wait ends in an error instead of a hang.
Fixture (in M): trip 11 with code RC234, owner user 53; users 48 and 49 each resolve it (through the real function).
```sql
insert into public.trips (id, name, created_by, invite_code) values (t0127.tid(11), 'Race trip', t0127.uid(53), 'RC234');
insert into public.trip_members (trip_id, user_id, display_name, role) values (t0127.tid(11), t0127.uid(53), 'Race Owner', 'owner');
select t0127.status(48, 'RC234'), t0127.status(49, 'RC234');   -- both: found
```
**Order 1: the join is in flight (open transaction), the rotation comes second.**
1. J: `select t0127.as_user(48); begin; select (public.join_trip_via_code('RC234', null, 'Racer 48')).id;` The whole function has run; the membership row exists but is NOT committed. Leave the transaction open.
2. R: `select t0127.as_user(53); select public.rotate_invite_code(t0127.tid(11));` Does it return at once, or wait? (M: `select pid, state, wait_event_type, wait_event, left(query, 50) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid();`)
3. J: `commit;` then R returns (if it waited). M: `select t0127.is_member(48, 11), (select invite_code from public.trips where id = t0127.tid(11));`
4. J (new transaction): `select t0127.as_user(48); select public.join_trip_via_code('RC234', null, 'Racer 48');` Expect `invalid invite code` (the code has changed).
Derived from reading, NOT observed: if the foreign key exists, the membership insert holds a lock on the trip row that the rotation (it changes a unique-indexed column) must wait for, so R waits for J's commit and the order is join, then rotation: the benign serial order.
**Order 2: the rotation is open (uncommitted), the join runs, the rotation commits second.**
5. M: `update public.trips set invite_code = 'RC234' where id = t0127.tid(11);` (puts the string back by hand so user 49's remembered resolve is current; this is the same-string case, on purpose).
6. R: `select t0127.as_user(53); begin; select public.rotate_invite_code(t0127.tid(11));` Leave it open.
7. J: `select t0127.as_user(49); select (public.join_trip_via_code('RC234', null, 'Racer 49')).id;` Steps 1 and 3 read committed data, where the trip still has RC234, so the checks pass. Does the membership insert then wait for R? Record it.
8. R: `commit;` J resumes (if it waited). Record: did J return a row (success) or an error?
9. J: repeat the call: expect `invalid invite code`.
Derived from reading, NOT observed: J's checks pass because the rotation is not committed, then J waits on the trip row and finishes after R commits: the join succeeds once although the code has changed by then. That is accepted limit 2 (LIMITS.md).
**Acceptance rule (the outcomes are documented, not forbidden):** in both orders the result must be one of (i) the join committed and the rotation came after it (serial order), or (ii) the join succeeded once although the rotation had committed first (accepted limit 2). It must NEVER be: a join that succeeds for an account with no recent remembered resolve; a join that succeeds with a code the account did not resolve; a second join, after both transactions ended, that succeeds with the old code. Write down, for each order: did the second session wait, which of (i)/(ii) happened, the final membership and the final code. Any other outcome is a finding.
Clean up: `delete from public.trips where id = t0127.tid(11);`

## E. Plan inspection: EXPLAIN of step 1 and step 3, generic and custom plan (automated P1-P5; manual repeat)
**What it shows, and what it does not.** It shows which relations and columns each statement uses and what it is keyed by. It does not prove which VALUES are bound:
that the bound values are stored ones is shown by the text (T11a, T11e, T11f, `static_check.py` section 6) and by reading.
Automated (in `test_0127.sql`, after the grant checks; INFO lines print the plans): each statement is PREPAREd, then `EXPLAIN (VERBOSE, COSTS OFF) EXECUTE` under
`plan_cache_mode = force_generic_plan` and `force_custom_plan`, with `enable_seqscan = off` for the call so that index choices show on tiny tables.
| Id | Statement | Asserted |
|---|---|---|
| P1 generic, P2 custom | step 1: `select a.resolved_trip_id, a.resolved_code from invite_code_attempts a where a.user_id = $1 and a.resolved_at > now() - interval '24 hours'` | reads `invite_code_attempts` only (no `trips`), by `user_id = $1` (custom: the user id), no other parameter |
| P3 generic, P4 custom | step 3: `select t.id from trips t where t.id = $1 and t.invite_code = $2` | reads `trips` only; the only parameters are the trip id ($1) and the stored code ($2); no `invite_code_attempts`; the sent code (ZZ999 in the run) is in no plan |
| P5 (control, printed) | v3's single query with the SENT code as $2: `... join trips t on t.id = a.resolved_trip_id where a.user_id = $1 and a.resolved_at > ... and a.resolved_code = $2 and t.invite_code = a.resolved_code` | not asserted: the line says whether the plan has `invite_code = $2` on `trips`. TRUE means equality propagation is real on that server for v3's shape (Second Opinion's point), and v3.1 removes it; FALSE means it was not seen on this version/plan, and v3.1 does not depend on it |
In the one case where step 3 runs, its second parameter has the same VALUE as the code sent (that is what the early exit just compared), but it is read from the account's
own row: a code the account already resolved through the throttle. A code that does not match the stored one never reaches a `trips` query.
Manual repeat (any psql, also useful on a copy of the real data later): `prepare s1(uuid) as select a.resolved_trip_id, a.resolved_code from public.invite_code_attempts a where a.user_id = $1 and a.resolved_at > now() - interval '24 hours';`,
`set plan_cache_mode = force_generic_plan; explain (verbose, costs off) execute s1('<uuid>');`, then `force_custom_plan`; the same for `s3(uuid, text)`. On PostgreSQL 16 or newer
`explain (generic_plan, verbose, costs off) <statement with $1, $2>` shows the generic plan without PREPARE.
Optional, on the real function (superuser; needs the contrib module auto_explain): `load 'auto_explain'; set auto_explain.log_min_duration = 0; set auto_explain.log_nested_statements = on; set auto_explain.log_verbose = on; set client_min_messages = log;`
then, as an account with no remembered resolve, `select public.join_trip_via_code('ZZ999');` (only step 1 appears in the LOG output) and, as an account that resolved AB234,
`select public.join_trip_via_code('ZZ999');` (step 1 only: the code differs) and `select public.join_trip_via_code('AB234');` (step 1 and step 3). Whether auto_explain shows `$n` or constants for the
nested statements of a PL/pgSQL function: UNKNOWN to the author; read what it prints.

## After applying to the live project (the owner, or a bot with his explicit go; read-only queries first)
Before: `supabase migration list` against the linked project (AGENTS.md "Concurrent branches can race on the next migration number"); confirm no `0127` there;
confirm the columns do not exist: `select column_name from information_schema.columns where table_name = 'invite_code_attempts';` (expect 5 rows; the migration
fails at its first statement if a `resolved_*` column already exists, by design).
After (all read-only):
1. `select proname, proacl, prosecdef, proconfig from pg_proc where proname in ('record_invite_code_attempt','invite_code_attempt_gate','resolve_invite_code','join_trip_via_code','join_trip_member_internal','rotate_invite_code');` Expect: the first two and `join_trip_member_internal` have an ACL with no `anon`, no `authenticated`, no PUBLIC (`=X/...` absent) entry; `rotate_invite_code` unchanged (granted to authenticated); `prosecdef` true; `proconfig` = `{"search_path=public, pg_temp"}` for record, resolve, join.
2. `select relrowsecurity, relforcerowsecurity, relacl from pg_class where relname = 'invite_code_attempts';` Expect `relrowsecurity` true; `relacl` with no `anon=`, `authenticated=` or `=` (PUBLIC) entry.
3. `select * from pg_policies where tablename = 'invite_code_attempts';` Expect 0 rows.
4. `select has_table_privilege('authenticated','public.invite_code_attempts','update'), has_table_privilege('anon','public.invite_code_attempts','update'), has_column_privilege('authenticated','public.invite_code_attempts','resolved_at','update'), has_column_privilege('authenticated','public.invite_code_attempts','resolved_code','update'), has_column_privilege('authenticated','public.invite_code_attempts','resolved_trip_id','update');` Expect five times false.
5. Trusted-schema CREATE (Second Opinion): `select r.rolname, has_schema_privilege(r.rolname, 'public', 'CREATE') from pg_roles r where r.rolname in ('anon','authenticated','service_role');` and `select exists (select 1 from pg_namespace n, aclexplode(n.nspacl) x where n.nspname = 'public' and x.grantee = 0 and x.privilege_type = 'CREATE');` Expect false for anon, authenticated and PUBLIC. If any is true, the `pg_temp`-last search path is only partial protection (report it; do not change it from this task).
6. The manual tests (two test accounts and a throwaway dinner with a minted code): A joins normally; B (never opened the page) calling `join_trip_via_code` directly with the right code gets `invalid invite code`; B opens the page then joins; C with a wrong code gets the same text; after 25 hours (or `resolved_at` set back by hand on throwaway data) the join fails until the page is reloaded.
7. NEW, the rotation case, throwaway accounts only: G opens `/join?code=OLD` (resolve); the dinner's owner presses "Reset code" and reads the new code; G submits the still-open form: expect the error text `invalid invite code`; G calls `join_trip_via_code` directly (or submits again) with the NEW code, several times: the same text every time; G opens `/join?code=NEW`: the card shows; G joins: works.
8. The exploit, throwaway accounts only: 9 wrong codes on the join page, then the account's own valid code, then 9 more wrong: the tenth is the last one checked; the page then shows "That's a lot of tries".
9. At the moment of applying, anyone with a join form already open gets one `invalid invite code` on submit and reloads (the form was rendered before the columns existed).
10. FINGERPRINT, read-only, run BEFORE applying and again AFTER, and compare the two outputs (the live equivalent of A3; and after an undo, of U6): 
```sql
select c.relrowsecurity, c.relforcerowsecurity, c.relacl::text, pg_get_userbyid(c.relowner) from pg_class c where c.oid = 'public.invite_code_attempts'::regclass;
select a.attname, a.attacl::text from pg_attribute a where a.attrelid = 'public.invite_code_attempts'::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum;
select policyname, permissive, roles::text, cmd, qual, with_check from pg_policies where schemaname = 'public' and tablename = 'invite_code_attempts';
select p.oid::regprocedure::text, p.proacl::text, pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig::text, md5(p.prosrc)
from pg_proc p where p.oid in (to_regprocedure('public.record_invite_code_attempt(boolean)'), to_regprocedure('public.resolve_invite_code(text)'),
  to_regprocedure('public.join_trip_via_code(text, uuid, text)'), to_regprocedure('public.invite_code_attempt_gate()'),
  to_regprocedure('public.join_trip_member_internal(uuid, uuid, text)')) order by 1;
```
Expected differences after applying: three more columns (attacl empty), and for record_invite_code_attempt, resolve_invite_code and join_trip_via_code a new md5 and
`proconfig = {"search_path=public, pg_temp"}`; nothing else. If `relacl` was NULL before (no explicit ACL), the migration's `revoke ... from public, anon, authenticated` may write an
explicit ACL: report it, it is harmless in kind. After an undo: every row equals the BEFORE output, except `relacl`/`attacl` if the migration's revokes changed a live grant (the undo does not put a revoked grant back, by design).

## Assumptions the first real run must confirm (the author could not)
1. **PostgreSQL 15 or newer.** Migration 0081 uses `security_invoker = true` views (its own comment says PG15+). `psql` 10 or newer for `\if :{?var}`. Supabase's real version is unknown to the author.
2. **The contrib module `pgcrypto` is installed** with the throwaway server (`supabase_shim.sql` and 0001 create it; 0122 calls `digest()`). A user-space build without contrib will fail at the shim.
3. **All 126 migrations apply to the shim without error.** Never tried. The scan found only: `pgcrypto`, `auth.uid()`, `auth.users`, `storage.buckets/objects/foldername`, `realtime.messages/topic/send`, `extensions` schema in a `search_path`, `pg_database_size`, `pg_stat_activity`. SQL-language functions are checked at creation, plpgsql bodies are not, so a missing object can also appear only at test time.
4. **`auth.users` columns:** the shim has `id, email, created_at, last_sign_in_at, email_confirmed_at, raw_user_meta_data`. If a migration or function needs another column, add it to the shim.
5. **The shim's default privileges match Supabase's** (AGENTS.md l.1587-1598 for functions; for tables inferred from 0074 l.36 needing a revoke). If live Supabase differs, the privilege checks prove less (or more) than they seem to. The check that settles it is the live query list above.
6. **Owner and superuser:** the throwaway applies migrations as a superuser; Supabase's `postgres` is not a superuser but has `BYPASSRLS`. The checks assume the function owner bypasses RLS on `invite_code_attempts` (true for any table owner without FORCE ROW LEVEL SECURITY; the repo has no FORCE statement; the live flag is printed as INFO F6 and is unknown).
7. **`auth.uid()` in the shim** reads `request.jwt.claim.sub` first, then `request.jwt.claims->>'sub'`, as Supabase's does; the tests set the first one for the whole session (`set_config(..., false)`).
8. **Each top-level statement of `test_0127.sql` is its own transaction; a DO block is one transaction.** The app sends one transaction per RPC call. Serial behaviour is therefore as in the app; concurrent behaviour is what section C is for. C2 and C3 are timing dependent (a pass shows no race in that run); C1 is deterministic. No step can hang the run: every psql the concurrency section starts has a server-side statement and lock timeout (120 s), each poll a 5 s deadline, and each race one shared 150 s deadline, after which the processes still running are stopped and reaped and their logs printed. Psql workers use the runner's bound connection (`WBW_THROWAWAY_DB_URL`; every `PG*` variable is cleared).
9. **`psql -1` (one transaction per migration file) mirrors `supabase db push`.** Unknown. X1 and X2/X3 test both possibilities: all-or-nothing, and statement by statement with a failure midway. In the second case the UNDO file is the way back.
10. **Seed inserts** (`auth.users`, `trips` with name, created_by, invite_code; `trip_members` with trip_id, user_id, display_name, role) rely on every other column having a default or being nullable (scanned in 0001, 0015, 0016, 0017, 0018, 0028, 0029, 0038, 0056, 0090, 0097, 0122; not run). The join path ends in the 0125 `join_trip_member_internal`; the resolve path calls `preview_trip_by_token` for non-members; the rotation tests call `rotate_invite_code`, `mint_invite_code`, `clear_invite_code` and `rotate_share_token` as members and owners of the seeded trips: all assumed to work on a bare seeded trip.
11. **Catalog expressions:** `proconfig` text is `search_path=public, pg_temp` (the regex allows any spacing after the comma); `aclexplode` grantee 0 = PUBLIC; `has_column_privilege` accepts the role names used. The fingerprint compares `proacl` text and `relacl` text: any difference, even a harmless one, is reported (A1, A2, U6, X1, X3 stop the run), which is the intent but may need a first look.
12. **`apply_all.sh` has had a syntax check only** (`bash -n`, bash 3.2.57: passed). It has never been executed. It uses `sleep 0.1` (falls back to `sleep 1`), `mktemp -d`, `awk`, `cmp`: all present on macOS and Linux.
13. **`static_check.py` uses its own SQL tokenizer** (comments, quotes, dollar quotes, semicolons), not a Postgres parser; it proves text equality, statement kinds and the rules named in its output, not behaviour. The quotes in the pack and brief are generated from the repo and then checked by it.
14. **Timing:** the INFO line is one rough sample on a local socket. It proves nothing about a network attacker and v3 claims nothing about timing (see REVIEW-PACK.md Q3).
15. **The notice format:** PASS lines are NOTICEs on stderr; `apply_all.sh` merges stderr into its log and counts lines containing `PASS  `. The concurrency verification steps write their NOTICEs to a second log, counted the same way.
16. **A race that this plan cannot reach:** a join already running when a rotation commits (no lock on `trips`) may still succeed; that is the same as the join having happened just before the rotation, and is listed as a known limit.
17. **`plan_cache_mode`** (PostgreSQL 12 and newer) and `to_regprocedure(text)` exist; `EXPLAIN` output can be read with `for r in execute 'explain ...'` and column `"QUERY PLAN"`. What the planner chooses on these tiny tables (index or sequential scan) is not predicted: P1-P4 assert only relations, columns and parameters, and the control P5 only prints.
18. **The differential tests (D1-D10, T15) use v3's join body as a test-only function.** They show v3.1 and v3 agree case by case on the throwaway database; they do not show anything about the live project. static_check.py proves the copy equals the v3 file's body.
19. **Foreign key from `trip_members.trip_id` to `trips`:** assumed (the seed deletes trips and expects the members to go; D7 deletes a trip) and the race in section D depends on its lock; not re-read here. If there is none, order 1 and order 2 of the race will show no waiting, and the outcome is (ii) in both.
20. **The fingerprint's expected A3 difference text** assumes the C collation sort order of `<object> <property>`; `pg_attribute.attacl` is NULL after a revoke that leaves an empty ACL (the first run will show it).
21. **No test of the live project is possible from here.** The live queries in "After applying" are the only live checks; the live ACLs, the FORCE RLS flag, CREATE on schema public and whether `supabase db push` is transactional stay UNKNOWN until the owner runs them.
