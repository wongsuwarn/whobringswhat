# Joining and invites

> **Covers:** the share-link door, the short invite-code door, the anonymous previews and what they may reveal, and identity-first activation after joining.
> **Read when:** before changing anything under `/join`, `preview_trip_by_token`, `resolve_invite_code`, `join_trip_member_internal` or `landingAfterJoin()`.

- **Joining**: `/join/[share_token]` shows an anonymous trip preview
  (`preview_trip_by_token`, granted to `anon`), then "which one are you?" —
  members are names first, accounts second; `join_trip_via_token` links
  `auth.uid()` to a claimed name or adds a new member. Auth pages accept
  `?next=` (app-relative only) so the journey resumes after login/signup.
  **The preview includes real list content, not just metadata** (migration
  0113, decided 2026-08-02): `preview_trip_by_token` and
  `resolve_member_invite_token` both now return an `items` array per list —
  name, category, needed/committed counts, `has_gap` — via a shared helper,
  `list_preview_items(list_id)`. Every masking rule that applies to a
  signed-in viewer applies at least as strictly here: personal lists are
  excluded via the same `owner_member_id is null` filter (0070's
  `list_owner_visible` semantics for an anon caller with no `auth.uid()`);
  `status` is masked packed→claimed the same way `items_visible` (0081)
  does, via `is_item_claimant` (always false for anon); dependent names
  mask via `can_see_real_name` (0090), a real gap `preview_trip_by_token`
  had before this — it never masked dependent names at all. `has_gap` is
  deliberately derived from the *masked* status, never the real one:
  computing it from the real status would let `needed`/`committed` alone
  leak whether an item is actually packed (a packed-but-undercommitted item
  would show `has_gap=false` with `committed < needed`, a combination only
  a real `'packed'` status can produce) — mirrors how the app's own
  `itemHasGap()` is always called downstream of `items_visible`'s masking,
  never upstream of it. `list_preview_items` takes a bare list id with no
  trip/token check of its own, so it must never be directly callable by
  `anon`/`authenticated` — **and `revoke execute ... from public` alone
  does NOT lock that down on this project**: confirmed live
  (`pg_proc.proacl`) that Supabase configures `alter default privileges
  ... for role postgres in schema public` to grant `execute` on every new
  function directly to `anon`/`authenticated`/`service_role` at creation
  time, a separate explicit per-role ACL entry, not access inherited
  through `PUBLIC` — a `revoke ... from public`-only migration left `anon`
  able to call the function directly until a second, explicit
  `revoke ... from anon, authenticated` was added. Check
  `select proacl from pg_proc where proname = '<fn>'` after any migration
  meant to lock a helper function away from anon/authenticated, rather than
  assuming a `public` revoke was enough. Rendered only from
  `/join/[token]/page.tsx` via `JoinListPreview.tsx` — deliberately not
  folded into `JoinCard` (shared with `/join?code=`), so the invite-code
  door's own deliberately-narrower preview is unaffected even though the
  underlying RPC payload it also happens to reuse (via `resolve_invite_code`
  → `preview_trip_by_token`) now technically carries the same item data.
  **Invite activation is identity-first once authenticated.** `JoinCard`
  (including signed-out auth actions) remains first; a signed-in non-member
  gets `JoinIdentity` before three representative gaps, with the complete
  masked inventory behind a closed native `Show all N` disclosure. A
  per-member token's preselected person is one filled `Join as <name>`
  action, with the new-person fallback still present. After a fresh join
  with no existing commitment, `landingAfterJoin()` routes to the most-needed
  writable list with `?filter=gaps` (the trip route itself for the common
  inline sole-list workspace); deep-link item/ask targets still win.
- **A second door: the short invite code** (`/join?code=AB321`, 0074/0086).
  Two letters then three digits, because a code read out across a kitchen is
  parsed by its shape first. Both doors share `JoinShell`, `JoinCard`,
  `JoinSignIn` and `JoinIdentity` (which owns the dependents-excluded rule
  once, for both) and end in the same SQL body,
  `join_trip_member_internal` — a change to how joining works must not land
  in only one of them. **That rule binds the actions too, and it was broken
  above the SQL for a while**: `landingAfterJoin()` lived inside
  `/join/[token]/actions.ts`, so `joinTripByCodeAction` never saw it and
  redirected to the bare trip page — a code-door joiner met a list *index*
  under the first-contribution prompt's "pick one thing below and say you'll
  bring it", with nothing pickable below it. It now lives in
  `src/lib/join-landing.ts`; every door calls it. Audit and evidence:
  `.pr-assets/wpt-activation-path-audit/` (`AUDIT.md` plus the captures).

  **The two-tier reveal is the whole design, and it is a privacy decision.**
  ~271,000 codes is guessable in a way a share token isn't, so
  `preview_by_invite_code` (granted to `anon`) returns a name and dates and
  nothing about anybody — never grow it — while `resolve_invite_code` is
  authenticated and rate-limited (10 failures/15 min/account, escalating past
  50 lifetime), which is what makes the fuller card safe to show. Per-account
  is the only throttle available: every RPC runs server-side, so Postgres
  would otherwise see one Vercel egress IP for every visitor combined. Two
  consequences worth knowing before touching this: the resolver's *return*
  carries the full `preview_trip_by_token` payload (0086) because a
  code-holder isn't a member yet and so cannot read `share_token` to fetch it
  themselves — returning the token instead was rejected, as holding a code
  must never quietly become holding the link; and nothing on this route may
  call the resolver more than once per render, which is why `/join` has
  static metadata where `/join/[token]` builds its own (a second call would
  halve everyone's attempt budget).

  The code is minted on render by `ensureInviteCode` — a deliberate
  render-time write (idempotent, permanent, at most once per trip), because a
  "get a code" button asks for a decision before showing the thing that would
  answer it. It returns the RPC's own value rather than re-reading
  `trip.invite_code`, which `getTripBundle`'s `cache()` still reports as null
  on the visit that mints. Link and code are independent capability columns
  with independent resets, and the confirm dialogs say so out loud; keep them
  independent.
