# Migrations

> **Covers:** applying migrations with the Supabase CLI, changing an RPC's signature without breaking deployed callers, and racing migration numbers across branches.
> **Read when:** before creating, numbering or pushing a migration.

Applied with the Supabase CLI against the linked project:

```
supabase db push --password "$(grep SUPABASE_DB_PASSWORD .env.local | cut -d= -f2)"
```

Migrations are numbered and live in `supabase/migrations/`.

**Changing an RPC's signature must keep the deployed API working.** Postgres
identifies a function by its list of input types, so `create or replace` with
a changed list creates a separate overload rather than replacing the
original, and calls can become ambiguous — even when the new parameter has a
default. Drop and recreate the exact signature in one migration only when the
callers `main` has deployed can still send the same arguments and consume the
result. For a breaking change, add a differently named RPC, deploy the callers
that use it, then retire the old RPC in a later migration. Before any drop,
check what depends on the function (views, other functions, policies); on
recreation, restore its intended `EXECUTE` grants and revokes — Supabase
grants `execute` to `anon` and `authenticated` on every new function.

**Concurrent branches can race on the next migration number.** More than one
in-flight branch off `main` may independently pick the same "next" number
before either merges, because the number is only free relative to files
`main` has, not relative to what's already been pushed to the shared linked
project by an unmerged sibling branch. Before trusting `ls supabase/migrations/`
to name a new file, check what the linked project itself has applied —
`supabase migration list --db-url "postgresql://postgres:$(grep SUPABASE_DB_PASSWORD .env.local | cut -d= -f2)@db.<project-ref>.supabase.co:5432/postgres"`
— and if the remote already has a version your local tree doesn't (an
unmerged sibling got there first), take the next truly free number instead.
`supabase db push` refuses outright when local/remote history diverges like
this (`LegacyDbPushMissingLocalError`); don't run its suggested
`migration repair --status reverted` against a migration you didn't write —
that rewrites another branch's tracking row. Reconcile the branch history
first: get the sibling's migration into your tree (rebase onto `main` once it
has merged, or coordinate with whoever owns that branch) so local and remote
agree, then `db push` normally. Touching different tables, columns or
functions does not by itself make applying SQL by hand safe. If a manual
fallback is still needed, check what your migration's objects depend on and
what depends on them, then apply the migration's SQL and its
`supabase_migrations.schema_migrations (version, name, statements)` row in
one transaction, so a failure leaves neither behind.
