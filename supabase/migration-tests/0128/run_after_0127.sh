#!/usr/bin/env bash
# run_after_0127.sh: apply 0128 to the THROWAWAY database that ../0127/apply_all.sh has just built (0001..0126, then 0127), and run
# test_0128.sql with the UNDO round trip. This is the order the passing run of 14 Nov 2026 used (187 checks, 371 with the UNDO round
# trip); see ../README.md. test_0128.sql does not depend on 0127, but this runner reuses the database apply_all.sh leaves behind.
#
# Usage: the same WBW_THROWAWAY_DB_URL as apply_all.sh (the same database), then
#   export WBW_THROWAWAY_DB=yes
#   export WBW_THROWAWAY_TOKEN_FILE=<the same file apply_all.sh used>
#   bash supabase/migration-tests/0128/run_after_0127.sh [path-to-repo]   # default: this checkout (read only)
# Before any write it checks, besides ../throwaway_guard.sh's checks, that ../0127/apply_all.sh initialized THIS database: the token in
# this run's private token file (WBW_THROWAWAY_TOKEN_FILE, required, no default) must match the row apply_all.sh wrote into it.
# NEVER point this at the live Supabase project: test_0128.sql inserts and deletes rows in public.trips and auth.users.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${1:-$(cd "$HERE/../../.." && pwd)}"
MIG="$REPO/supabase/migrations/0128_preview_by_invite_code_no_postcode.sql"
UNDO="$HERE/0128_UNDO_DO_NOT_APPLY_UNLESS_ROLLING_BACK.sql"
PSQL=()

die() { echo "run_after_0127.sh: $*" >&2; exit 2; }

command -v psql >/dev/null 2>&1 || die "psql not found on PATH"
[ -f "$MIG" ] && [ -f "$UNDO" ] && [ -f "$HERE/test_0128.sql" ] || die "0128, its UNDO file or test_0128.sql is missing"
# shellcheck source=../throwaway_guard.sh
. "$HERE/../throwaway_guard.sh"
wbw_bind_throwaway
wbw_require_disposable

# The database must be the one ../0127/apply_all.sh initialized (its token, not just its schema: after 0127 is applied to production,
# production has 0127's columns too). Every check below fails closed (wbw_expect: a failed query refuses too).
wbw_require_token_file
[ -s "$TOKEN_FILE" ] || die "the token file $TOKEN_FILE is empty: run ../0127/apply_all.sh on this database first, with the same WBW_THROWAWAY_TOKEN_FILE"
TOKEN="$(head -n 1 "$TOKEN_FILE")"
[[ "$TOKEN" =~ ^[0-9a-f]{32}$ ]] || die "the token file $TOKEN_FILE does not hold a token written by ../0127/apply_all.sh"
wbw_expect t "select to_regclass('wbw_migration_tests.initialized_by') is not null" \
  "this database must have been initialized by ../0127/apply_all.sh (wbw_migration_tests.initialized_by)"
wbw_expect 1 "select count(*) from wbw_migration_tests.initialized_by where runner = '0127/apply_all.sh' and token = '$TOKEN'" \
  "this database must have been initialized by the ../0127/apply_all.sh run that wrote $TOKEN_FILE"
# And 0127 must be applied in it.
wbw_expect 1 "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'invite_code_attempts' and column_name = 'resolved_code'" \
  "0127 must be applied in this database: run ../0127/apply_all.sh to the end first"

echo "== apply 0128 (one transaction)"
"${PSQL[@]}" -1 -f "$MIG" >/dev/null

echo "== test_0128.sql with the UNDO round trip"
cd "$HERE"
"${PSQL[@]}" -v "undo_file=$UNDO" -v "mig_file=$MIG" -f test_0128.sql
echo "run_after_0127.sh: finished (look for 'RESULT: ALL ... CHECKS PASSED')"
