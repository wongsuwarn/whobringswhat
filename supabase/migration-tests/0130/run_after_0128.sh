#!/usr/bin/env bash
# run_after_0128.sh: apply every migration after 0128 (0129, 0130, …) to the
# THROWAWAY database that 0127/apply_all.sh then 0128/run_after_0127.sh built,
# and run test_0130.sql (grant matrix). NEVER point this at a live Supabase
# project.
#
# Usage: the same WBW_THROWAWAY_DB_URL as the earlier runners, then
#   export WBW_THROWAWAY_DB=yes
#   export WBW_THROWAWAY_TOKEN_FILE=<the same file apply_all.sh used>
#   bash supabase/migration-tests/0130/run_after_0128.sh [path-to-repo]
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${1:-$(cd "$HERE/../../.." && pwd)}"
MIGDIR="$REPO/supabase/migrations"
PSQL=()

die() { echo "run_after_0128.sh: $*" >&2; exit 2; }

command -v psql >/dev/null 2>&1 || die "psql not found on PATH"
[ -f "$HERE/test_0130.sql" ] && [ -f "$HERE/expected_grants.sql" ] || die "test_0130.sql or expected_grants.sql is missing"
[ -f "$MIGDIR/0130_advisor_grants.sql" ] || die "0130_advisor_grants.sql is missing from $MIGDIR"
# shellcheck source=../throwaway_guard.sh
. "$HERE/../throwaway_guard.sh"
wbw_bind_throwaway
wbw_require_disposable

wbw_require_token_file
[ -s "$TOKEN_FILE" ] || die "the token file $TOKEN_FILE is empty: run ../0127/apply_all.sh first, with the same WBW_THROWAWAY_TOKEN_FILE"
TOKEN="$(head -n 1 "$TOKEN_FILE")"
[[ "$TOKEN" =~ ^[0-9a-f]{32}$ ]] || die "the token file $TOKEN_FILE does not hold a token written by ../0127/apply_all.sh"
wbw_expect t "select to_regclass('wbw_migration_tests.initialized_by') is not null" \
  "this database must have been initialized by ../0127/apply_all.sh (wbw_migration_tests.initialized_by)"
wbw_expect 1 "select count(*) from wbw_migration_tests.initialized_by where runner = '0127/apply_all.sh' and token = '$TOKEN'" \
  "this database must have been initialized by the ../0127/apply_all.sh run that wrote $TOKEN_FILE"
wbw_expect 1 "select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'invite_code_attempts' and column_name = 'resolved_code'" \
  "0127 must be applied in this database: run ../0127/apply_all.sh to the end first"
wbw_expect 1 "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'preview_by_invite_code' and p.prosrc !~* 'postcode'" \
  "0128 must be applied in this database: run ../0128/run_after_0127.sh first"

echo "== migrations after 0128 (each file in one transaction, in name order)"
count=0
for f in $(LC_ALL=C ls "$MIGDIR"/*.sql | LC_ALL=C sort); do
  [[ "$(basename "$f")" < "0129" ]] && continue
  echo "   apply $(basename "$f")"
  "${PSQL[@]}" -1 -f "$f" >/dev/null
  count=$((count + 1))
done
echo "   $count migration files applied"
[ "$count" -ge 2 ] || die "expected at least 0129 and 0130, found $count"

echo "== test_0130.sql"
cd "$HERE"
"${PSQL[@]}" -f test_0130.sql
echo "run_after_0128.sh: finished (look for 'RESULT: ALL ... CHECKS PASSED')"
