# Migration tests (throwaway Postgres only)

SQL tests for migrations that change live security functions. They are **not
migrations**: nothing here is in `supabase/migrations/`, so `supabase db push`
never applies any of it. Never point these scripts at the live Supabase
project — they insert and delete synthetic rows, and the UNDO files reopen the
holes the migrations close.

| Folder | Tests | Migration |
| --- | --- | --- |
| `0127/` | `apply_all.sh` → `test_0127.sql`, transaction tests X1–X3, concurrency tests C0–C3, UNDO round trip | `0127_join_via_code_needs_recent_resolve.sql` |
| `0128/` | `run_after_0127.sh` → `test_0128.sql`, UNDO round trip | `0128_preview_by_invite_code_no_postcode.sql` |
| `0130/` | `run_after_0128.sh` → applies 0129 then 0130 (and any later file), `test_0130.sql` grant matrix | `0130_advisor_grants.sql` |

`supabase_shim.sql` stands in for the bits of Supabase a plain Postgres lacks
(the `anon`/`authenticated` roles, `auth.uid()`, `auth.users`, …).

## Running

You need `psql` and a disposable Postgres (17 was used) with an **empty**
database you are the superuser of. The runners connect to
`WBW_THROWAWAY_DB_URL` and nothing else: they clear every `PG*` variable and
ignore `~/.pgpass`, service files and `~/.psqlrc` (`throwaway_guard.sh`).
Before any write they refuse a database that

- doesn't carry the provisioning mark (the comment below), or is named
  `postgres`, `template0` or `template1`;
- sits on a server with Supabase's own roles (`supabase_admin`,
  `authenticator`, …), which every Supabase project has and a plain Postgres
  doesn't.

Every one of those checks fails closed: if a check's query can't run, or
answers anything but the exact expected value, the runner refuses.

`0127/apply_all.sh` also refuses a non-empty database (it needs an explicit
"empty" answer), then writes a random token into
`wbw_migration_tests.initialized_by` and into this run's private token file.
That file is required, with no default: create one per run with `mktemp`
(mode 600) and pass the same path to both runners in
`WBW_THROWAWAY_TOKEN_FILE`, so concurrent runs can't overwrite each other's
token. `0128/run_after_0127.sh` writes nothing unless that token is in the
database it's pointed at.

Locally, with Docker:

```
docker run --rm -d --name wbw-throwaway -e POSTGRES_PASSWORD=throwaway \
  -e POSTGRES_DB=wbw_throwaway -p 127.0.0.1:55432:5432 postgres:17
export WBW_THROWAWAY_DB_URL=postgresql://postgres:throwaway@127.0.0.1:55432/wbw_throwaway
# the provisioning mark: only ever on a database you just created for this
psql -X -d "$WBW_THROWAWAY_DB_URL" -c "comment on database wbw_throwaway is 'wbw-disposable-migration-tests'"
export WBW_THROWAWAY_DB=yes
export WBW_THROWAWAY_TOKEN_FILE="$(mktemp)"   # new for each run
bash supabase/migration-tests/0127/apply_all.sh
bash supabase/migration-tests/0128/run_after_0127.sh
bash supabase/migration-tests/0130/run_after_0128.sh
docker stop wbw-throwaway
```

`apply_all.sh` builds the database from `supabase/migrations/` up to 0126,
takes fingerprints, applies 0127 and runs its tests. `run_after_0127.sh` then
applies 0128 to the same database and runs its tests. Each prints `PASS <id>`
lines and ends with `RESULT: ALL <n> CHECKS PASSED`; any failure stops with a
non-zero exit.

The local Supabase stack from PR #269 (`wpt-localdb`) isn't needed: these run
on plain Postgres.

CI runs the three scripts in that order on every PR that touches
`supabase/migrations/` or this folder (`.github/workflows/migration-tests.yml`,
Postgres 17 in a throwaway service container that the job marks disposable
right after it starts, with a per-run token file from `mktemp`). The build-up step replays only migrations below 0127,
then 0127 and 0128 themselves; `0130/run_after_0128.sh` then replays every
remaining file (0129, 0130, …). A later migration is picked up by that step.

## Last results

14 Nov 2026, Postgres 17.12, fresh throwaway database, run by Systems
Administrator, on files byte-identical to the ones in this folder and in
`supabase/migrations/` (sha256 prefixes: 0127 `61fd83b40dc7`, test_0127
`d4e4f241e460`, 0128 `3b2b2a6d2c79`, test_0128 `24ebdc07a863`):

- 0127: 184 checks in the main run, 253 with the UNDO round trip, 18 concurrency checks; 0 errors, exit 0.
- 0128: 187 checks in the main run, 371 with the UNDO round trip; 0 errors, exit 0.

Since then the runners changed (paths, to fit this folder layout, and the
connection guard above), and `test_0127.sql` gained T8e–T8h (the app's
re-resolve recovery for two invites open at once). The migrations did not
change.

Not automated: the manual rotation/join race (`0127/TEST-PLAN.md` section D)
and the optional `auto_explain` check.

## After applying to production

`0127/TEST-PLAN.md` ("After applying to the live project") lists the read-only checks (`proacl`,
`has_table_privilege`, manual joins). For 0128, the header of the migration
lists three SQL-editor checks and one signed-out RPC call.

The migration headers still say "STATUS: DRAFT … Not in the repo": they were
kept byte-for-byte as tested. Applying is the owner's call, with the command in
`docs/agents/migrations.md`.
