# Database, permissions and privacy masking

> **Covers:** why every write goes through an RPC, `can_write_list()` and list scopes, personal-list read privacy, per-viewer masking views (`items_visible`, `trip_members_visible`), invites by email, list rename, owner-until-joined.
> **Read when:** before writing SQL, an RPC, a migration that touches grants/RLS/views, or any code that reads `items`/`trip_members`.

## Writes go through RPCs

**Never write to a table with `.insert()`, `.update()`, or `.delete()` from
the app.** Every mutation goes through a `security definer` Postgres function
called via `supabase.rpc(...)`.

This is not a style preference. This project's JWTs are signed with ECC
(P-256), and Supabase has an open bug where `auth.uid()` is not reliably
visible during RLS policy evaluation on direct-table `INSERT`/`UPDATE`, while
resolving correctly inside RPC calls and on `SELECT`:
<https://github.com/supabase/supabase/issues/43066>

A direct `.insert()` fails with `42501 new row violates row-level security
policy` even though the user is properly authenticated. The failure looks like
a permissions bug and isn't one — it will cost hours if you don't know.

Every RPC resolves `auth.uid()` itself and checks scope before writing. See
`supabase/migrations/0002_trip_rpcs_and_fixes.sql` for the reasoning;
`0003`–`0010` hold the full set (claims/offers, subgroup lists, charge state,
join-via-token, meal↔shopping wiring, next-time notes, gear returns,
clone/update/delete trip).

Since 0027 the database *enforces* RPC-only writes: the 0001-era
`for all using (is_trip_member(...))` direct-write policies are dropped
(SELECT stayed — trip-wide read visibility is intended; 0070 narrowed that
to everything *except* a personal list, see below). They were broader
than `can_write_list()` and only unexploitable because of the ECC-JWT bug
above failing closed; household isolation must not depend on an upstream
bug staying unfixed. 0027 also made claims idempotent — unique on
`(item_id, trip_member_id, kind)`, `claim_item` merges on conflict with
`greatest()`, `accept_offer` folds an accepted spare into an existing
commitment by summing — and added owner-only `rotate_share_token` ("Reset
it" on the People tab) plus the unique index on `trips.share_token`.

The one sanctioned exception to "no direct writes": the **offline tick
queue** (`src/lib/offline-queue.ts`) replays through the same RPCs from the
browser with the user's own session — it is still RPC-only, just called
client-side.

## Permissions live in `can_write_list()`

A list has exactly one of three scopes: the whole trip (`subgroup_id` and
`owner_member_id` both null), one subgroup, or one person
(`owner_member_id`, 0070 — mutually exclusive with `subgroup_id`, enforced by
a check constraint). Writable when you're a trip member **and** the list is
whole-group, owned by *your* subgroup, or personal to *you*. Every mutating
RPC calls `can_write_list()`; `src/lib/lists.ts` mirrors it client-side purely
so the UI can avoid offering controls that would fail. **The database is the
enforcement point** — never rely on the UI check alone.

Other subgroups' lists are readable trip-wide (so the group can spot gaps) but
never writable. Charging is scoped the same way: you can't charge a device in
someone else's house.

**A personal list is the one thing that is not readable trip-wide** — the
deliberate reversal of 0027's "SELECT policies stay". It came from a real
first-time user asking how to keep her medication on a list of her own: a
household of one gave write isolation and *zero* read privacy, so the name
would have shown up in the share digest, the export, the trip-wide gap count
and — worst — in `preview_trip_by_token`, which is granted to `anon`. Others
see nothing: not the list, not a placeholder, not an item count, and a guessed
URL 404s. Trip-wide counts therefore legitimately differ per viewer.

Read scoping lives in `list_owner_visible()` (0070) and four SELECT policies —
`lists`, `items`, `item_claims` and **`trip_messages`**, which is easy to miss
because threads anchor on `item_id`. Enforcing it in RLS means the app's own
read paths self-heal, since `getTripLists` → `getTripBundle` runs on the
user's session. **`security definer` functions bypass RLS and must be audited
one at a time** — 0070's header carries that audit and the invariant that
makes it finite: *anything outbound or shared computes from the shared set
only.* The share digest is outbound **even for the owner** (it's plain text
pasted into a group chat), which RLS cannot help with — `shareableGaps()` in
`src/lib/items.ts` is that filter. `clone_trip` remaps `owner_member_id`
through its existing `_member_map`; leave it out and every personal list turns
group-visible in the clone.

**Packed status is masked per viewer — a column-level rule, not a row-level
one, enforced at both the app layer and the database.** Decided (2026-07-31): everyone can see WHO claimed an item (needed to avoid duplicate
buying and spot real gaps), but only the claimant can see whether they've
actually packed it — a non-claimant reading `items.status = 'packed'` must
see `'claimed'` instead. RLS can't do column-level masking, so `items_visible`
(migration 0081, the schema's first view) selects every `items` column with
`status` replaced via a `case`/`is_item_claimant()` check.
`getTripLists`/`getList` (`src/lib/data/trips.ts`) embed through it
(`items:items_visible(...)`, aliased back to `items` so nothing downstream
changed) — confirmed live that PostgREST infers a view's foreign keys from
its base table as long as the FK columns (`list_id`, `id`) are in the view's
own top-level SELECT, before relying on it. `getItem`/`getTripCategories`
(the app's other two read paths) also go through `items_visible`, not the
raw table.

**The raw-table-read gap is closed (migration 0084).** 0081 initially left
`items_visible` `security_invoker = true`, so the view was only as strict as
the base table's own grants — and `authenticated`/`anon` still held ordinary
table-level SELECT on `items` (the project's default schema grant), so a
direct `GET /rest/v1/items?select=status` with any trip member's own token
returned the true value regardless of the mask. Migration 0082 tried the
obvious fix (run the view as its owner, revoke `items` from
`authenticated`/`anon`) and 0083 reverted it on `main`: 0070's `item_claims`
and `trip_messages` SELECT policies both reference `items` directly inside
their own USING clause, which evaluates with the *querying role's*
privileges, so revoking the grant broke those policies too. 0084 does the
real fix: `items_visible` drops `security_invoker`; two new `security
definer` predicates, `item_claim_visible(item_id)` and
`message_item_visible(item_id)` — separate functions, not one shared one,
because at least one `trip_messages` writer
(`0067_demo_messages.sql`, a seeder that inserts directly rather than through
`post_message`) doesn't guarantee item/trip_id would stay in sync under a
shared predicate — replace those two policies' inline `EXISTS` checks so
they no longer depend on the querying role's own `items` grant; then
`revoke select on items from authenticated, anon` actually holds.
Any *new* code that reads `items` directly (`.from("items")`) will now get
`permission denied for table items` for `authenticated`/`anon` — always read
through `items_visible`.

The realtime broadcast (0078) needed a separate fix, since it can't be masked
per-recipient: one `realtime.send` reaches every subscriber on the trip-wide
topic, so `mask_item_status_for_broadcast()` unconditionally downgrades every
`packed`→`claimed` in the payload, full stop. Each RPC's own JSONB *return*
(the acting user's own optimistic paint) stays true/unmasked — deliberately,
since the actor always sees their own real state. Accepted v1 gap: because
that one broadcast is always masked, **any** broadcast touching an item —
not just the claimant's own other device, but someone else's unrelated edit
(`update_item`, `set_pack_last`, another claim) — can revert the claimant's
own packed tick in their own open tab until they refresh. A second
`member:<id>`-scoped topic to fix that was left out as not worth the
authorization surface it would add.

**A dependent's display name is masked per viewer, same shape as packed
status.** Decided (2026-07-31): a small child (`is_dependent`) has
no account to set their own privacy, but a parent may want their name hidden
from other households. `trip_members.anonymize_name` (migration 0090) is the
flag; `trip_members_visible` mirrors `items_visible` exactly — every
`trip_members` column, `display_name` replaced via a `case`/
`can_see_real_name()` security-definer check. Real name if the viewer is the
target's own household (`subgroup_id` equality, `is not distinct from` so
two `null`s — "no households set up on this trip" — count as one shared
household, not a mismatch that would hide a kid's name from their own
parents on the common no-subgroups trip) or the viewer *is* the target;
masked to `left(display_name, 1) || '.'` otherwise. `getTripMembers()`
(`src/lib/data/trips.ts`) is the sole read path and embeds through the view
(`trip_members_visible`, aliased back), plus the one nested `trip_members`
embed under `item_claims` in `ITEMS_WITH_CLAIMS_SELECT` (claimant chips) —
both needed the swap; everything else (People tab, meal assignment, avatar
initials, "for" filters) already flows through `getTripMembers`/
`getTripBundle`, confirmed by grep before starting. Setting/clearing the
flag (`set_member_anonymize_name`) is deliberately gated by the *same*
`can_see_real_name()` check, not left open like `set_member_dependent`
(0013, any trip member may flip that one) — this one is a privacy choice,
and another household toggling it off would defeat the point; the People
tab only renders the toggle where it would actually succeed, mirroring the
`canWriteList()`-style client-side echo of a server check elsewhere in this
file. **Same accepted v1 gap as items** (see 0084 above, not yet closed for
`trip_members`): the view is `security_invoker = true`, so a direct
`.from("trip_members")` read with a real member's own token still bypasses
the mask — closing it needs the same three-part surgery 0084 did for items
(two policies reference `trip_members` directly in their own USING clause —
`dietary_tags`, `0001_init.sql:270,275`, and `trip_thread_reads`,
`0066_trip_messages.sql:97-104` — plus `trips_blocking_account_deletion()`,
0057, is deliberately `security invoker` not `security definer`), left for a
dedicated follow-up rather than bundled into 0090. **display_name's gap is
still open** — 0097 (below) closed the *narrower* version of this same
problem for two brand-new columns without needing that three-part surgery,
which is a usable precedent but doesn't by itself close this one.

**A member can rename themselves after joining, and a household can rename
its own dependent (migration 0104).** Decided (2026-08-01): joining
sets `display_name` once with no way to change it later. `set_member_
display_name(p_member_id, p_name)` deliberately does **not** reuse
`can_see_real_name` (0090) even though that function already answers "who
may act on this member's name" for the anonymize_name toggle it backs — its
both-null-counts-as-one-household carve-out was reasoned for a *read*
("don't hide a kid's name from their own parents on a trip with no
households set up"), where failing open is harmless. A write can't reuse it
as-is: on the common no-households trip every member shares
`subgroup_id is null`, so `can_see_real_name` is true for every other member
too, which would let any joined adult rename any other joined adult. The
rule here is narrower — rename yourself, always; or rename a same-household
member who has no account of their own (`user_id is null`, the exact shape
a dependent has, since `join_trip_member_internal` refuses to link a
`user_id` to an `is_dependent` row) — mirroring the "unlinked members are
manageable, linked ones aren't" idiom `set_member_dependent`'s own UI gate
and 0014's owner-until-joined allowance already use elsewhere in this file.
Security definer, granted to `authenticated` only, same as
`set_member_anonymize_name`. The People tab's rename control
(`(tabs)/people/page.tsx`) mirrors that exact check client-side, but lives
in the always-expanded detail panel below each member's summary row rather
than as a pencil beside the name itself — a link or form nested inside
`<summary>` risks double-firing the native disclosure toggle alongside its
own click, so this one control breaks from the "pencil on the thing it
edits" convention (`TripTitle.tsx`, the list page) on purpose. URL-driven
(`?rename=<memberId>`), same pattern as those; a failed submit (an empty
name, or a refused rename) reopens the same form via `rename`/`rename_name`
echoed back through the error redirect rather than just dropping it, same
"don't discard the typed value" rule `app-architecture.md` names for other
redirect-on-error paths. Renaming doesn't interact with join-time name
matching — `join_trip_member_internal` (0097) resolves
an existing member row by its `id`, never by `display_name`, so nothing
caches or indexes on the old name for a later rename to go stale against.

**Per-member invite by email (0097).** `trip_members` gained `invite_token`
(mints on `add_trip_member(..., p_email)`, same shape as `share_token`),
`invited_email` and `invited_by` — a per-person capability link, alongside
the existing trip-wide `share_token`/`invite_code`. Masked per-viewer
(decided 2026-08-01): only the account that entered the email
(`invited_by = auth.uid()`) can read it back; everyone else on the trip sees
only that an invite is pending (`invite_pending`, a plain boolean, not
sensitive). `resolve_member_invite_token(p_token)` is its own independent
`anon`-granted function (not a widened `preview_trip_by_token` — same
one-function-per-capability-token rule `preview_by_invite_code` already
established), and unlike `preview_trip_by_token` it *does* mask a
dependent's name via `can_see_real_name()`, since it's a fresh surface with
no excuse to carry that pre-0090 gap forward. `member_invite_sends` throttles
minting to 20/account/hour (mirrors `invite_code_attempts`'s shape); hitting
it never blocks the member from being added — `add_trip_member` just skips
minting a token, same as it silently drops `p_email` outright for a
dependent (a dependent has no account to ever link, so a token/email is a dead
end). The email itself is discarded on join (`join_trip_member_internal`'s
linking branch nulls `invited_email`/`invited_by`) but **not on an
expiry** — there is no expiry mechanic here (permanent token, same as
`share_token`/`invite_code`), so an email for an invite nobody ever acts on
persists indefinitely; accepted v1 gap, no cron in this project to sweep it.
`clone_trip`'s explicit member-copy column list (see below) deliberately
does **not** carry `invite_token` forward — a stale token resolving into the
wrong cloned trip's member row would be a real bug, not a style nit.

**New precedent worth knowing before adding another sensitive column to an
already-broadly-granted table: a column-level `REVOKE` does nothing while a
table-wide `GRANT` remains in place** — confirmed empirically (`has_column_
privilege` still returned true for a revoked column with the table-wide
grant intact) before 0097 shipped. The working fix is `revoke select on
<table> from authenticated, anon;` immediately followed by `grant select
(<every pre-existing column>) on <table> to authenticated, anon;` — every
column that existed before keeps its exact prior access, only the new
column(s) are left out. This is *narrower* than 0084's full closure (which
needed a security-definer view plus rewriting inline `EXISTS` policy
checks) and doesn't require touching any of `trip_members`' three known
blockers, because none of them reference the new columns. A masking
function feeding a `security_invoker = true` view (`member_invited_email`/
`member_invite_pending`, same shape as `can_see_real_name`/
`is_item_claimant`) has to be granted `execute` to **both** `authenticated`
and `anon` even if only `authenticated` ever gets a non-null answer — a
function referenced in a granted view's target list has its `EXECUTE`
privilege checked at executor init, before RLS row-filtering, so an
anon query against a view granted to anon can error out before it ever
gets the chance to correctly return zero rows.

Task 1 (backend: schema, RPCs, masking, rate limit, `src/lib/email.ts` Resend
send helper) shipped in 0097. Task 2 (People-tab email input + "Invite sent"
status, join-side preselect UI, drafted email copy, the `/trust`+`/privacy`
edits report §4 requires) shipped in a follow-up PR, along with one piece of
backend the report's split didn't anticipate: **0097 left the per-member
door with no way to actually join through it.** `resolve_member_invite_token`
is read-only, and the existing write path, `join_trip_via_token`, resolves
its trip exclusively through `trips.share_token` — a member's own
`invite_token` lives in a different column on a different table, so nothing
could turn "here's who this link is for" into an actual join. Migration 0099
adds `join_trip_via_member_token(p_token, p_member_id, p_display_name)`,
mirroring `join_trip_via_code`'s exact shape (its own resolver, funnelling
into the shared `join_trip_member_internal`); `joinTripViaMemberTokenAction`
(`src/app/join/[token]/actions.ts`) is its own action, same "each door owns
its own action" precedent as `joinTripAction` vs `joinTripByCodeAction`.
`/join/[token]/page.tsx` tries `previewTripByToken` first, then
`resolveMemberInviteToken` — `JoinCard`/`JoinIdentity` take optional
`preselectName`/`preselectMemberId` props (a single highlighted "I'm Nadia"
button plus the ordinary "Not them?" fallback, rather than the full "which
one are you?" list), and an `already_joined` resolution renders a friendly
dead-end instead of erroring at RPC time. `RESEND_API_KEY` is now configured
in Vercel production and this worktree's `.env.local`; the Task 2 PR verified
a real send end-to-end (Resend API → delivered inbox) rather than only a
stubbed `fetch`.

Scope is set at birth via `create_list(p_personal => true)` and changed later
via `set_list_scope` — **never take an owner uuid as a parameter**, or a caller
can mint a list owned by someone else, invisible to its supposed owner and to
everyone else. Both resolve the caller's member row from `auth.uid()`.
Converting a shared list *to* personal is refused once anyone else has left a
mark on it (an item they added, a claim they hold), otherwise any member could
walk off with the group's packing list.

The scope selector is offered on **every group trip, households or not**. It
used to be gated on having a household, which is exactly why the user who
asked for this never saw a choice at all. Solo trips still see nothing — every
list there is already yours.

**A list can be renamed (migration 0107).** Until now this genuinely didn't
exist — 0070's own comment on `set_list_scope` said so plainly ("there is no
update_list, no rename_list"), because scope was the thing people got wrong
first and naming never got the equivalent RPC. `set_list_name` mirrors
`set_list_scope`'s shape exactly: security definer, gated on
`can_write_list()`, refuses an empty (post-trim) name. On the full list page's
non-solo header (`lists/[listId]/page.tsx`), a pencil next to `list.name`
reuses the same `?rename=1` URL-driven toggle and `PencilIcon` the solo
branch already uses to rename the trip's own name — the two branches share
`renaming`/`renameHref`/`cancelRenameHref`, differing only in which form
(`renameTripAction` vs the new `renameListAction`) and which underlying value
they edit. Unlike a trip's name, a list's name has no derived fallback, so an
empty submission there is a plain validation error rather than "go back to
auto".

**One deliberate exception (0014): the trip owner may write to a household's
lists while nobody in that household has joined.** Whoever starts a trip
usually holds the data — Priya kept the packing list in a spreadsheet and
handed it to Simon — and without this the list has nowhere to land, because
the only people allowed to place it don't have accounts yet. The permission
*self-revokes*: `subgroup_has_joined_member()` flips the moment someone claims
their name via the invite link, and the owner is locked out again with nothing
to remember to switch off. It is not an admin mode, and there is deliberately
no admin mode — arbitrary data surgery belongs in a migration run with the
database password, never in a bypass wired into the app.

`canWriteList()` in `src/lib/lists.ts` mirrors this and takes an optional
`allMembers` argument to evaluate it; omit that argument and it falls back to
the strict household rule, which is the safe direction to be wrong in. It
checks the personal branch **first**, so the owner-until-joined allowance can
never reach a personal list — `can_write_list()` is shaped the same way for
the same reason.
