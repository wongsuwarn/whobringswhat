<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Who Brings What

Who Brings What (whobringswhat.app, formerly We Pack Together — the repo and
some internal names keep the old name) is shared packing and planning for
group trips and events. A trip holds lists; lists hold items; people claim or
are assigned items. The organising rule is **the app should be exactly as
complicated as the trip is**: a solo trip is a plain checklist, a
two-household camp gets coverage tracking and scoped lists, and nothing in
between leaks across. Next.js App Router on Vercel, Supabase (Postgres, Auth,
Realtime, Storage) behind it.

## Commands

| What | Command |
| --- | --- |
| Dev server | Start it through the preview tooling from `.claude/launch.json` (config `we-pack-together-dev`, port 3000), not `npm run dev` in a raw shell |
| Build | `npx next build` |
| Types | `npx tsc --noEmit` |
| Lint | `npx eslint .` |
| Unit tests | `npm test` (Vitest over `src/lib/**/*.test.ts`; `npm run test:watch` to watch) |
| Visual regression | `npm run test:visual` (Playwright; only meaningful inside the pinned Linux image — see `docs/agents/testing-and-visual-checks.md`) |
| Full-page captures | `scripts/capture-screens.mjs` (`npm run capture`; conventions in `.pr-assets/README.md`) |
| Apply migrations | `supabase db push --password "$(grep SUPABASE_DB_PASSWORD .env.local \| cut -d= -f2)"` — read `docs/agents/migrations.md` first |

## Hard rules

**The data.** This is the live site's database. It currently holds only
Simon's test data, but real users may sign up at any time. In testing,
maintenance and direct database work (scripts, SQL, the dashboard,
migrations), never delete, reset or bulk-change data unless it belongs to a
test account whose email matches a `+tag` plus-address of the founder's email (`FOUNDER_EMAIL`) or Simon
has said so for that specific case. This doesn't restrict the app's own
features that let a signed-in user change or delete their own data — see the
self-service exception in the SAFETY rule below.

- **Never commit or push to `main`** (added 2026-11-22). Work on a feature
  branch and go through a pull request.
- **Two Supabase projects** (updated 2026-12-08). Vercel Production uses the
  live project; every Preview build (each PR, and `main` itself) uses a
  separate staging project, so preview testing never touches real data.
  Production deploys only from the `production` branch, which Simon promotes
  to. Migrations are applied by Simon only, staging first and then live, and
  a migration applied live must still work with whatever `production` has
  deployed.
- **Migrations are additive for tables, columns and data** (added
  2026-11-22). Add tables, columns and rows. Never drop, rename or `TRUNCATE`
  a table; never drop or rename a column or change it in place in a way that
  breaks deployed code (such as a type change `main` can't read or write);
  never delete or rewrite existing rows in a migration — unless Simon has said
  so for that specific case. (Approved data surgery still goes in a
  migration, never in an in-app bypass — there is deliberately no admin
  mode.) **RPC signatures must keep the deployed API working.** A changed
  list of input types creates a separate overload rather than replacing the
  function, which can make calls ambiguous — even when the new parameter has
  a default (0079 exists to clean up ten of these). Drop and recreate the
  exact signature in one migration only when callers `main` has deployed can
  still send the same arguments and consume the result. For a breaking
  change, add a differently named RPC, deploy the callers that use it, then
  retire the old RPC in a later migration. Before dropping, check what
  depends on the function; on recreation, restore its intended `EXECUTE`
  grants and revokes (see the lock-away rule below). A body-only change keeps
  `create or replace`.
- **The service-role key** (`SUPABASE_SERVICE_ROLE_KEY`): never commit it,
  never prefix it `NEXT_PUBLIC_`, and **never give it to Vercel Preview**
  (added 2026-11-22). It belongs only in Vercel Production and,
  when you need it, your own gitignored `.env.local`.
- **SAFETY: in testing, maintenance and operational cleanup, any script or
  code path using the admin API to delete, ban, or destructively mutate a
  user account must first assert that the target email matches the
  test-account pattern — a `+tag` plus-address of `FOUNDER_EMAIL` — (or is an id the
  script just created itself in the same run, captured directly from the
  signup/create response) — and must refuse/abort loudly if that assertion
  fails.** This is the same test-account pattern as the data rule above.
  **The one exception is user-requested self-service deletion:**
  `deleteAccountAction` in `src/app/account/actions.ts` runs only when the
  signed-in user asks to delete their own account, and takes the target id
  solely from server-verified `supabase.auth.getUser()` — never from form
  input, a parameter or an observed token. It checks for the service-role key
  before touching any data, removes the user's data through the
  `delete_own_account` RPC, then deletes the auth user. Keep it that way;
  every other destructive admin-API path follows this rule. Never target an account id sourced from an incidentally-observed
  session, token, or tab. Never wrap a destructive admin call in a silent
  `.catch` "just in case"; if the call shouldn't matter, don't make it at
  all. This project's real-account-deletion incident (Simon's production
  account deleted by a defensive cleanup script targeting an observed token
  id) was prevented from repeating only by enforcing this rule.
- **Writes go through RPCs.** Never `.insert()`, `.update()` or `.delete()` a
  table from the app; every mutation is a `security definer` Postgres
  function called via `supabase.rpc(...)` that resolves `auth.uid()` itself
  and checks scope. The database enforces this (0027). The one sanctioned
  client-side caller is the offline tick queue, which replays through the
  same RPCs. Why (the ECC-JWT RLS bug, 42501 errors): `docs/agents/database-and-permissions.md`.
- **The database is the enforcement point.** `can_write_list()` decides
  writes; `src/lib/lists.ts` only mirrors it so the UI doesn't offer controls
  that would fail. Never take an owner uuid as an RPC parameter.
  `security definer` functions bypass RLS and must be audited one at a time;
  anything outbound or shared computes from the shared set only.
- **Lock helper functions away from `anon`/`authenticated` explicitly.**
  Supabase grants `execute` on every new function to both directly, so
  `revoke ... from public` alone is not enough; check `pg_proc.proacl`. A
  column-level `REVOKE` does nothing while a table-wide `GRANT` remains.
- **Before numbering a migration, check what the linked project has
  applied**, not only `supabase/migrations/`. Never run `migration repair`
  against a migration you didn't write.
- **The `/ops` founder gate never gains a bypass** — no dev flag, no
  `NODE_ENV` clause.
- **Leave no ownerless test rows.** Scratch trips need a linked test-account
  member or `is_demo = true`; test templates need a real `owner_user_id`.
  Delete what your own test created when it's done.
- **Never delete the QA fixtures**: the QA account's `QA fixture — do not
  delete` and `QA solo fixture — do not delete` gatherings are durable visual
  fixtures.

## Rules that apply to every change

- **Server-first, and the app keeps working with JavaScript disabled.** This
  is a permanent architectural invariant. Interactions are
  `<form action={serverAction}>` plus a redirect; panels and sheets are
  URL-driven (`?item=<id>`). Client enhancement on top of working markup is
  fine; a control rendered *solely* by client state, or a server action
  deleted because "the client does it now", breaks it. Watch for it in
  review — it hides in diffs that only add code, and in deletions that remove
  the last no-JS route.
- **Read items through `items_visible`, never the raw `items` table** (it
  masks packed status per viewer; `authenticated`/`anon` have no SELECT on
  `items`). Read members through `getTripMembers()` /
  `trip_members_visible`, which masks dependants' names.
- **Writes through RPCs** (hard rule above). Server actions wrap RPC calls in
  `tryAction`, take an explicit `return_to` where a control appears on more
  than one page, echo the user's input back on an error redirect, and call
  `revalidatePath(\`/trips/${tripId}\`, "layout")` (or
  `revalidateTripFromPath()`) before redirecting back to a trip page. Submit
  buttons are `SubmitButton`.
- **Progressive disclosure is a hard requirement.** Group vocabulary
  (claims, coverage, offers, "needs someone") never appears on solo trips;
  subgroup sectioning never appears without subgroups; quantity meters never
  appear when only one is needed. Group-ness counts packers, not dependants.
  Solo ≠ simple: search, filters and bulk edits are not group-gated.
- **Trust copy is only ever the truth.** Every promise on `/trust` must be
  checkably true in this codebase; anything aspirational is labelled so.
- **Legal pages change in the same commit.** If a promise changes, `/trust`,
  `/privacy`, `/terms` and the front-door reassurance lines change together.
- **Never call `notFound()` from a layout** — it renders a blank page; let
  each page raise its own.

## Before you finish

Run all four; the project is expected to stay clean. CI (`checks.yml`) runs
tsc, eslint and `next build`; run `npm test` yourself.

```
npx tsc --noEmit
npx eslint .
npm test
npx next build
```

Then verify UI changes in a browser rather than by construction. If you
changed anything `ItemRow` or `AddItemForm` renders, CI's separate visual
regression job will go red until you regenerate its baselines in the pinned
Linux image and commit them — you can't run that check usefully on a Mac (see
`docs/agents/testing-and-visual-checks.md`).

## Where to read more

These files are not imported automatically. Read every matching file before
writing or reviewing a change.

| When you are… | Read |
| --- | --- |
| Writing SQL, an RPC, RLS, grants or views; reading `items`/`trip_members` | `docs/agents/database-and-permissions.md` |
| Creating, numbering or pushing a migration | `docs/agents/migrations.md` |
| Adding a page, route, client island, server action or error path; changing the item sheet, grouping or search | `docs/agents/app-architecture.md` |
| Changing `ItemRow`, `ItemSheet`, `AddItemForm`, quantities, claims or the trip page's sole-list view | `docs/agents/items-rows-and-sheet.md` |
| Touching the trip store, `EnhancedForm`, Tier-1 RPC returns, realtime, offline (`sw.js`, `offline-queue.ts`), or server actions that redirect to a trip page | `docs/agents/live-sync-and-optimistic-writes.md` |
| Changing `/join`, invite links or codes, previews, or post-join landing | `docs/agents/joining-and-invites.md` |
| Testing sign-up/sign-in, using test accounts or two sessions, Google sign-in, the Tailscale dev setup, `chrome-devtools-axi` | `docs/agents/auth-and-local-testing.md` |
| Changing `/ops`, ops metrics, or creating scratch data in SQL | `docs/agents/ops-mission-control.md` |
| Editing the sample trip/event or how samples are offered | `docs/agents/sample-trip-and-event.md` |
| Redesigning a flow, changing claim/coverage maths, templates, `/trust`, `/privacy`, `/terms` | `docs/agents/product-decisions.md` |
| Changing the dashboard, `dashboard.ts`, `focal.ts` or the map route | `docs/agents/dashboard.md` |
| Changing the logo, header, trip nav, navigation destinations, `/how-it-works` | `docs/agents/brand-and-navigation.md` |
| Adding or restyling a screen, section, panel or button shape | `docs/agents/visual-system.md` |
| Changing the landing page, marketing copy, specimens, OG images or meta description | `docs/agents/landing-and-marketing.md` |
| Writing CSS/Tailwind, fonts, colours, hit areas, marketing motion, view transitions | `docs/agents/styling.md` |
| Making any UI change; running unit tests, captures, or the visual regression snapshots | `docs/agents/testing-and-visual-checks.md` |
| Wanting to know why something used to be different (not current rules) | `docs/history/agents-md-history.md` |

## Maintaining this file

Keep this file under **32 KiB** (`wc -c AGENTS.md` < 32768). It holds only
what applies to almost every session: commands, hard rules, always-apply
rules, the finish checklist and the index above. New detail goes in the
matching `docs/agents/` file (or a new one, added to the index), not here.
Don't `@`-import `docs/` files from here or `CLAUDE.md`. Point to the
authoritative file or command rather than repeating what the code shows;
prefer pruning to appending. When a rule stops being true, move the old text
to `docs/history/` rather than leaving it in place.
