# throwaway_guard.sh: sourced by 0127/apply_all.sh and 0128/run_after_0127.sh. Binds every psql call in a runner to ONE explicitly
# provisioned, disposable database and nothing else. Never executed on its own.
#
# The target is given only by WBW_THROWAWAY_DB_URL (a postgres:// URL with host, port, user, password and database). Every libpq
# environment variable (PGHOST, PGDATABASE, PGOPTIONS, PGSERVICE, PGSSLMODE, ...) is cleared first, and ~/.pgpass, service files and
# ~/.psqlrc are ignored, so nothing in the caller's shell can point a runner somewhere else or change how it connects.
#
# Before any write, wbw_require_disposable checks the target positively, rather than guessing from its host name:
#   * the database carries the marker comment WBW_DISPOSABLE_COMMENT, which only the provisioning step sets (the CI job right after its
#     service container starts, or you, by hand, on a local Docker container; see README.md);
#   * it is not named postgres, template0 or template1 (a Supabase project's database is "postgres");
#   * the server has none of Supabase's own roles (supabase_admin, authenticator, ...): a plain Postgres has none, every Supabase
#     project has them.
#
# Every safety query fails CLOSED: wbw_expect dies if psql itself fails (cannot connect, error, ...) and otherwise requires the exact
# expected value, so an empty or unexpected answer can never fall through to a write.
#
# The token that ties 0128/run_after_0127.sh to the database 0127/apply_all.sh initialized lives in a private per-run file that the
# caller creates (mktemp: mode 600) and passes to BOTH runners in WBW_THROWAWAY_TOKEN_FILE. There is no default path, so two runs at
# once can never read or overwrite each other's token.

WBW_DISPOSABLE_COMMENT="wbw-disposable-migration-tests"

# wbw_bind_throwaway: validates the inputs, clears libpq's environment and sets PSQL (an array) to a psql bound to the URL.
wbw_bind_throwaway() {
  [ "${WBW_THROWAWAY_DB:-}" = "yes" ] || die "set WBW_THROWAWAY_DB=yes to confirm the target is a disposable database"
  [ -n "${WBW_THROWAWAY_DB_URL:-}" ] || die "set WBW_THROWAWAY_DB_URL=postgresql://user:password@host:port/dbname (the disposable database; see README.md)"
  case "$WBW_THROWAWAY_DB_URL" in
    postgres://*|postgresql://*) ;;
    *) die "WBW_THROWAWAY_DB_URL must be a postgres:// or postgresql:// URL" ;;
  esac
  local v
  for v in $(compgen -e); do
    case "$v" in PG*) unset "$v" ;; esac
  done
  unset DATABASE_URL
  export PGPASSFILE=/dev/null PGSERVICEFILE=/dev/null PGSYSCONFDIR=/nonexistent
  PSQL=(psql -X -q -v ON_ERROR_STOP=1 -d "$WBW_THROWAWAY_DB_URL")
}

# wbw_expect <expected> <sql> <why>: runs one read-only query and dies unless psql succeeded AND it returned exactly <expected>.
# Fails closed: a psql failure, an empty answer or any other value all refuse.
wbw_expect() {
  local want="$1" sql="$2" why="$3" got rc=0
  got="$("${PSQL[@]}" -At -c "$sql")" || rc=$?
  [ "$rc" -eq 0 ] || die "a safety check could not run (psql exited $rc), so refusing: $why"
  [ "$got" = "$want" ] || die "$why (expected '$want', got '$got'): refusing"
}

# wbw_require_disposable: refuses unless the bound database passes the three checks above. Read-only.
wbw_require_disposable() {
  wbw_expect t "select coalesce(shobj_description(d.oid, 'pg_database'), '') = '$WBW_DISPOSABLE_COMMENT' and d.datname not in ('postgres', 'template0', 'template1') from pg_database d where d.datname = current_database()" \
    "the target database must be marked disposable (comment on database <name> is '$WBW_DISPOSABLE_COMMENT') and named other than postgres/template0/template1"
  wbw_expect 0 "select count(*) from pg_roles where rolname in ('supabase_admin', 'supabase_auth_admin', 'supabase_storage_admin', 'supabase_replication_admin', 'supabase_read_only_user', 'authenticator', 'pgbouncer')" \
    "the target server must have none of Supabase's own roles (a server that has them is a Supabase project, not a throwaway Postgres)"
}

# wbw_require_token_file: sets TOKEN_FILE to the caller's private per-run token file (WBW_THROWAWAY_TOKEN_FILE, required, no default).
# It must already exist as a regular file (not a symlink) owned by the current user with mode 600, which is what mktemp creates.
wbw_require_token_file() {
  TOKEN_FILE="${WBW_THROWAWAY_TOKEN_FILE:-}"
  [ -n "$TOKEN_FILE" ] || die "set WBW_THROWAWAY_TOKEN_FILE to a private per-run file, the same one for both runners: export WBW_THROWAWAY_TOKEN_FILE=\"\$(mktemp)\" (see README.md)"
  [ -f "$TOKEN_FILE" ] && [ ! -L "$TOKEN_FILE" ] || die "WBW_THROWAWAY_TOKEN_FILE ($TOKEN_FILE) must be an existing regular file, not a symlink: create it with mktemp"
  [ -O "$TOKEN_FILE" ] || die "WBW_THROWAWAY_TOKEN_FILE ($TOKEN_FILE) must be owned by you"
  local mode
  mode="$(stat -c %a "$TOKEN_FILE" 2>/dev/null || stat -f %Lp "$TOKEN_FILE" 2>/dev/null)" || die "could not read the mode of $TOKEN_FILE"
  [ "$mode" = "600" ] || die "WBW_THROWAWAY_TOKEN_FILE ($TOKEN_FILE) must be private (mode 600, as mktemp creates it), not $mode"
}
