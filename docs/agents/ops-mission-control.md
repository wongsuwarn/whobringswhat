# Mission Control (/ops)

> **Covers:** the founder-only `/ops` page, how to view it locally, its layout exceptions, and how growth metrics exclude founder/test accounts and scratch trips.
> **Read when:** before touching `/ops`, `ops_metrics()`, `record_ops_snapshot()`, `test_account_ids()`, or creating scratch trips directly in SQL.

**Seeing /ops locally needs no code change, and the gate must never gain a
bypass.** `isFounder()` (`src/lib/ops/founder.ts`) compares the signed-in
email to the `FOUNDER_EMAIL` env var and fails closed when it's unset, so a
local view is configuration: create a founder `+tag` test account
(admin API, `email_confirm: true`), point **gitignored `.env.local`** at it
for the session, restore the real value after, and delete the account under
the destructive-admin-call SAFETY rule in `AGENTS.md`. Never add a
dev-only flag or an "or NODE_ENV === 'development'" clause to that check —
the whole design is one comparison with nothing else to audit. Re-verify
both 404s (signed out, and signed in as a non-founder) against the same
build after touching anything on this page; evidence conventions in
`.pr-assets/wpt-brand-ops-pass/README.md`.

The page follows the ruled `SectionHeader` grammar (the Kit List composition
pass finally reached it), with one deliberate exception: the Health and
Growth **gauge clusters stay tiles**, because side-by-side containment is
what makes a cluster of meters comparable at a glance — same precedent that
spared `KpiTile` in slice 7. Everything that was a *panel-stack wrapper* —
Targets, the activation funnel, the blind-spot trio, both null-data prose
fallbacks — is now rows on the paper. Two things that bite when a meter
leaves a white card: its track needs `bg-hairline-strong` (plain `hairline`
is 1.13:1 against the paper ground — the `ListRow` fix), and a stack of
bar-bearing rows takes **no** hairline dividers, since each row's own bar
already reads as the rule.

`ops_metrics()`/`record_ops_snapshot()` (0068, filtered in 0085) exclude the
founder's own account and test accounts from `users_total`, `active_30d`,
`trips_real`, `invite_joins` and their `weekly_*` arrays — via
`test_account_ids()`, a shared SQL helper matching the founder's email (plus
any `local+tag@domain` variant — the founder `+tag` test-account
convention above) and `src/lib/ops/test-accounts.ts`'s
`EXCLUDED_TEST_EMAILS` (hand-edited, same pattern as `TARGETS` in
`targets.ts`) for accounts predating that convention. `last_activity_at` and
the lists/items/claims/messages/asks/gear footer counts are deliberately
unfiltered — the former tracks the free-tier auto-pause clock, where the
founder's own traffic is real traffic. Daily history for connections and the
Prometheus disk/memory/load gauges starts in migration 0121: old
`metrics_snapshots` rows are intentionally null, and
`src/app/api/ops-snapshot/route.ts` must keep passing the external scrape into
the service-role-only `record_ops_snapshot` RPC (SQL cannot fetch it itself).
Connections are a point-in-time trend, never a “days to cap” resource.
A trip is treated as test data based
on its *creator's* account, even if a real member later joined it — the
simplest defensible default. A `created_by is null` trip (owner account
deleted, or — confirmed live, see below — a scratch trip inserted directly
against the database and never linked to any account) can't be matched
against any email pattern by itself; `trips_real`/`weekly_trips` (0092) only
count it as real if some *other* current member is a real, non-test linked
account. Named, accepted tradeoff: a genuinely real trip whose creator
deleted their account *and* every other member is still unlinked (invited
but nobody's clicked "that's me" yet) now reads as excluded too —
`delete_own_account` normally blocks deletion once anyone else has joined,
so this should be rare-to-impossible via the in-app write path; the exposure
is really about out-of-band writes (direct SQL, admin API) bypassing that
guarantee.

**Don't leave ad-hoc scratch trips with `created_by`/`user_id` null in the
shared project.** Three found live inflated `trips_real` to 3 while
`users_total` read 0 — dev/test trips inserted directly against the
database rather than through `create_trip`, never linked to any account.
When creating scratch/test trip data directly in SQL: link a real
test-account member (founder `+tag` convention above), mark
`is_demo = true`, or delete the trip once the test is done — this is the
live site's database, so only ever delete what your own test created.
