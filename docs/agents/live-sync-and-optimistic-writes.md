# Live sync, optimistic writes and offline

> **Covers:** Tier-1 optimistic writes (`TickIntent`, `EnhancedForm`, `TripStoreProvider`), `revalidatePath` rules, reconcile pitfalls, realtime broadcast topics, and the offline service worker/queue.
> **Read when:** before touching the trip store, `EnhancedForm`, a Tier-1 RPC's return shape, a server action that redirects to a trip page, realtime, or `public/sw.js`/`offline-queue.ts`.

- **Optimistic writes, Tier-1 only (live-sync Phase 2).** Migration 0075
  changed every Tier-1 RPC (`set_item_status`, `claim_item`, `accept_offer`,
  `update_item`, `set_charge_state`, `set_pack_last`, `set_item_for`,
  `unclaim_item`) from returning a bare row (or, for `unclaim_item`, `void`)
  to returning `jsonb` — `{item, claim}` for the ones with a claims side
  effect, `{item}` for the rest, `{claim_id, item_id, item}` for
  `unclaim_item` — a decision from the live-sync design: the RPC
  reports back everything it affected rather than the client re-deriving
  "packing implies claiming" or relying on a later realtime echo.
  Authorization/security behavior is unchanged; only the return shape is.
  `updateItem` in `src/lib/data/trips.ts` unwraps `data.item`; every other
  wrapper already discarded its return value and needed no change.
  Wired to this so far: the list/Mine **tick** controls, `ItemSheet`'s
  status pills and charge toggle (`self` threaded one level further
  through `ItemSheetSlot`'s `constants` bag so the sheet can paint the
  same optimistic claim chip), and — a later pass — every other write
  control on the sheet: for-member/category chips, pack-last, is-gear,
  claim/unclaim/accept-offer/assign, claim quantity. `TickIntent`
  (`src/lib/store/trip-store.ts`) has one variant per control kind;
  `applyOptimisticTick`/`reconcileTick` switch on `intent.kind` rather
  than sniffing the RPC result's shape, since the caller already knows
  which of the three jsonb shapes (`{item,claim}`, `{item}`,
  `{claim_id,item_id,item}`) or two bare-row shapes (`set_item_gear`,
  `set_claim_quantity` — both predate the Tier-1 jsonb rollout and were
  never migrated) to expect. `TripStoreProvider`'s `dispatch` switches
  the same way to pick which `supabase.rpc(...)` call to make; `category`
  is the one kind that needs the item's *other* current fields
  (name/quantity_needed/notes) to send alongside — read via a `findItem`
  helper closed over the live `lists` state, the same "read the row,
  write it back" shape `setItemCategoryAction` already used server-side.
  The one control still deliberately NOT converted: the free-text
  "+ New" category box — it already has its own explicit Save button
  from a prior data-loss fix, and free text must not autosave/optimistic-
  paint on every keystroke. `claim`'s "how many" select and
  `claim_quantity`'s "Update" select can be changed by the user after
  render, so `EnhancedForm` reads the live selected value out of the DOM
  at submit time (`resolveLiveIntent`) rather than trusting whatever
  `intent` those two forms were built with. None of these new kinds are
  wired into the offline outbox (`PendingOp` in `offline-queue.ts` still
  only covers `status`/`charge`) — a deliberate, documented gap, not an
  oversight; `TripStoreProvider`'s `isQueued`/`dispatch` both narrow on
  kind before touching the offline queue so this doesn't need `PendingOp`
  itself to grow. `EnhancedForm` (`src/components/EnhancedForm.tsx`) generalizes the
  old `OfflineTickForm` (deleted) into the report
  §3.4 progressive-enhancement mechanism: paint optimistically, dispatch the
  RPC client-side, reconcile with the returned row on success, roll back and
  fall through to the real server-action POST on failure. `TripStoreProvider`
  owns `applyOptimistic`/`dispatch`/`isQueued`; `reconcileTick` in
  `trip-store.ts` is the pure merge function, which carries a claim's
  `member` join forward from whatever local copy already has it (the RPC's
  raw `item_claims` row has none). The offline queue
  (`src/lib/offline-queue.ts`) is folded in as `dispatch`'s offline branch —
  `pushOp`'s existing per-`(kind,itemId)` collapse rule is the store's write
  rule too — and `OfflineProvider` (mounted above any trip, so it can't call
  `useTripStore()`) broadcasts each drained op's RPC result as a
  `wpt-op-applied` window event for a mounted `TripStoreProvider` to
  reconcile; it no longer `router.refresh()`s, which would clobber
  not-yet-drained optimistic state.
  `StoreItem` (`src/components/StoreItem.tsx`) is the render-prop wrapper
  that makes a whole row (not just the tick mark) reactive to the live store
  copy — `ItemRow` and `MineRow`/`ChargeableRow` wrap themselves in it so a
  tick's optimistic paint includes the claim chip with no pop-in, not just
  the checkmark. **This wrapper's function child cannot cross a Server→Client
  boundary** — React errors "Functions are not valid as a child of Client
  Components" if a Server Component (no `"use client"`) renders it directly.
  That's why `ItemRow` (`src/components/ItemRow.tsx`) and `MineRow`
  (`src/components/MineRow.tsx`, extracted out of `mine/page.tsx` for
  exactly this reason — an async page can't itself be a Client Component)
  are `"use client"` themselves, calling `StoreItem` from inside their own
  client tree rather than being called *with* it from a Server Component.
  **Aggregate counts** (a list's "N/M packed", a filter chip's badge, the
  Mine tab's "N of M still to pack") need the same live-store treatment as
  a single row, or they go stale until reload — the same bug class
  `StoreItem` fixes for one item, just summed across many.
  `useLiveListStats`/`useLiveStatusCounts` (`src/components/LiveListStats.tsx`)
  and `useLiveMineSummary` (`src/components/MineSummaryLive.tsx`) are the
  hooks; `computeStatusCounts` (`src/lib/list-view.ts`) is the shared
  status-count math `computeListViewState` also uses. **These are hooks,
  not render-prop components** — the same Server→Client function-child
  boundary above means a Server Component can't invoke them with a
  render-prop child, so each call site is its own small `"use client"` leaf
  (`ListRow`, `OtherHouseholdRow`, `ListSubtitleLive`, `SoleListStatsBlock`,
  `MinePlateSummary`/`MineLastMinuteHeading`) taking plain data props, not a
  function — `GroupControls` is the one exception, since it was already a
  client component and just consumes the hook directly in its own render.
  Two non-obvious bugs from getting `EnhancedForm`'s fallback path wrong,
  worth knowing before touching it again: (1) `form.requestSubmit()` on
  failure re-fires the *same* `onSubmit` listener — the browser doesn't
  distinguish a JS-triggered resubmit from a user click — so without a
  one-shot bypass ref it retries forever against a failing RPC (confirmed
  live: 500+ requests in seconds). (2) a hidden `<input>` whose `value` is
  derived from the live (still-optimistic) item status can submit the
  *wrong* toggle direction in the fallback POST, because `undo()`'s
  `setLists` hasn't committed to the DOM yet when `requestSubmit()` reads
  the form synchronously afterward — `EnhancedForm` force-sets that field
  from `intent.value` immediately before calling `requestSubmit()`.
  **`EnhancedForm` is trip-store-scoped and must not be pulled onto a
  non-trip page just to reuse it** (`useTripStore()` throws outside a
  `TripStoreProvider`). `/gear` isn't a trip page, so its "shared with
  crew" eye toggle (`src/components/GearSharedToggle.tsx`) is a small
  standalone copy of the same optimistic-paint/bypass-ref/fallback-POST
  shape, scoped to just that one control — the pattern to copy for any
  future instant-feel control outside trip scope, rather than wrapping
  the page in a `TripStoreProvider` it has no other use for.
- **A server action that `redirect()`s back to a trip page must
  `revalidatePath(\`/trips/${tripId}\`, "layout")` first, or `TripStoreProvider`'s
  client store goes stale until a real reload.** `TripStoreProvider` is
  mounted in `trips/[tripId]/layout.tsx` — a parent *layout* segment. Next's
  server-action redirect always re-renders the target *page* segment fresh
  (confirmed live: item rows never went stale across dozens of trials), but
  a layout segment above it is served from the client Router Cache unless
  explicitly busted, same as `addMemberAction`'s existing comment in
  `trips/[tripId]/actions.ts` already said. Any control that isn't wired
  into the optimistic `TickIntent`/`EnhancedForm` dispatch path (delete,
  bulk edit, add-item) depends entirely on this for its effect to show up
  in anything reading `useTripStore()` — aggregate counts
  (`useLiveListStats`/`useLiveMineSummary`, see below for their own
  server-fallback fix), and `ItemSheetSlot`, which now falls
  back to this render's own server-fetched items (`serverItems`, same shape
  as `StoreItem`'s row-level fallback) when the store doesn't have the open
  item yet — **`revalidatePath` alone is not always enough**, even though it
  makes the *server* recompute fresh data: a live bug Simon reported
  (2026-08-01) showed `addItemAction`'s self-assign quick-add path (`assign_to`
  defaults to the current user, so a plain add also fires a second RPC call,
  `claimItem`, after `addItem`) landing on a redirect whose fresh data — a
  server-side log confirmed the new item was already present in that exact
  response — still didn't reach the client store on the very next render,
  while a plain add (one RPC only) never showed the gap. `router.refresh()`
  was tried and reverted; `OfflineProvider`'s own comment two paragraphs
  below already names why it doesn't belong in this store's tree.
  **The aggregate-count hooks' own gap (`useLiveListStats`/
  `useLiveStatusCounts`/`useLiveMineSummary`) was fixed later
  (`wpt-packed-count-mismatch`), and the original "cosmetic, self-corrects
  on the next real navigation" characterization above was wrong** — live
  reproduction (reported by Simon, "11 of 37 packed doesn't look right" on a
  real event) showed a self-assigned quick-add's item missing from every
  "N of M" count indefinitely, not just for one render: ordinary in-app tab
  navigation (Group lists ↔ My stuff ↔ Who's coming) does **not** remount
  `TripStoreProvider` or refetch its `initial` prop — the App Router keeps a
  parent layout segment mounted across sibling route changes — so the store
  stayed stuck on its stale `lists` snapshot for the rest of the session;
  only a full page load corrected it. `useLiveListItems`
  (`LiveListStats.tsx`) now merges per-item — for each id in `serverItems`
  (this render's fresh source of truth), the store's live copy wins if
  present, else the server's copy fills the gap — same fallback shape as
  `StoreItem`'s and `ItemSheetSlot`'s, generalized from "one item" to "every
  item in the list." `useLiveMineSummary` needed the same merge across
  *every* list on the trip, so it gained a `serverLists` parameter
  (`getTripBundle`'s `lists`, unfiltered) threaded through
  `MinePlateSummary`/`MineLastMinuteHeading` from `mine/page.tsx` — it had
  no server-data parameter at all before this, unlike the list-scoped hooks.
  `src/app/trips/[tripId]/lists/[listId]/actions.ts` had zero
  `revalidatePath` calls until this was found (`deleteItemAction`,
  `bulkUpdateItemsAction`, `addItemAction` now have it) — a real bug
  reported as "deleted item doesn't disappear until refresh," which
  root-caused to this rather than to the item row itself. The delete form
  in `ItemSheet.tsx` also didn't pass `return_to`, so `deleteItemAction`
  ignored where the sheet was opened from and always bounced to the full
  list page — fixed alongside, since the two bugs compounded (the bounce
  is what put a stale trip-page Router Cache entry within reach of
  browser Back). **Every other mutating action in that file was still
  missing it** — found via a live bug Simon reported where the pack_last
  ("Can't bring it until you go") badge never appeared until refresh.
  Live reproduction on a fresh scratch trip showed the *happy path*
  (optimistic `EnhancedForm` dispatch succeeding) already reflects
  pack_last/charge_state/to_buy/is_gear instantly with no revalidation
  needed — the gap only bites the fallback path this file's own
  `EnhancedForm`/`TOGGLE_FIELD_NAME` comments already document (JS off, not
  yet hydrated, or the dispatch itself throwing — e.g. the
  `crypto.randomUUID`-on-insecure-context gotcha below). `revalidateTripFromPath()`
  (a small helper next to `landing()`) is now called before every
  success redirect in this file; it derives tripId from the landing path
  rather than a `trip_id` form field, because `ItemRow.tsx`'s tick control
  and `QuickClaimButton` don't carry one — only `item_id`/`return_to` — so
  reading `formData.get("trip_id")` directly would silently no-op for
  those two. Add the same call to any new mutating action in this file.
- **`reconcileTick`/`applyOptimisticTick` inserting-on-missing (closes the
  final piece of the self-claim quick-add staleness saga above).** The
  "happy path already reflects instantly" claim two paragraphs up was
  itself incomplete: `upsertItem` (`trip-store.ts`) only ever *updates* an
  item already present in `TripStoreProvider`'s `lists` — if the
  `revalidatePath`/Router-Cache race above isn't won by the time the user
  acts, `reconcileTick` silently no-op'd even though the RPC itself
  succeeded and the database updated correctly. Urgent live bug reported by Simon
  (`wpt-cant-mark-packed-urgent`, 2026-08-02, the night before a real
  event): "Mark it packed" did nothing via either the sheet's primary button
  or the row's tick, no error shown. Root-caused live with a temporary debug
  trace showing `upsertItem` reporting `changed: false` for a just
  self-claimed item's own first tick, while the same click's
  `set_item_status` RPC returned 200 and the row genuinely flipped to
  `packed` in the database — confirmed on the real reported item too
  (`Beach rackets and ball`, Memorial Park Chingford Picnic) after the fact:
  it was already correctly `packed` server-side with one clean claim, so
  this was purely a client-side rendering gap, never a data problem.
  Every *read* path already treats "item missing from the store" as
  expected and recoverable (`ItemSheetSlot`'s `serverItems` fallback,
  `StoreItem`'s per-item merge, both above) — `insertIfMissing` is the same
  acceptance on the write side: when `upsertItem` finds nothing to update,
  insert the RPC's own authoritative `item` (plus, for status/claim/assign/
  accept_offer, the one claim it returned) as a new entry in the list it
  belongs to, rather than dropping the update. `gear_photo_url`/
  `gear_photo_path` aren't part of a Tier-1 RPC's row and default to null on
  insert — a minor, self-healing gap next to the change that actually
  matters. `claim_quantity` is deliberately left unfixed — it predates the
  Tier-1 jsonb rollout and returns a bare `item_claims` row with no `member`
  join, so there's nothing to construct a full claim from for a genuinely
  missing item; changing a claim's quantity on an item the store doesn't
  even have yet is a narrower edge case than "mark newly-added item packed."
- **`reconcileTick`'s `"unclaim"` case must only ever remove the one claim
  actually being unclaimed (`c.id !== r.claim_id`), never a blanket
  "strip every optimistic-prefixed claim on this item" filter** — found and
  fixed live (`wpt-spare-after-unclaim-bug`, distinct from the
  `wpt-cant-mark-packed-urgent`/#174 bug above, reproduced against `main`
  with #174 already merged). Withdrawing a commitment ("I can't anymore")
  and immediately re-claiming the same item as an offer ("I have a spare")
  races two RPCs on one item; if unclaim's response lands while the offer's
  `claim_item` RPC is still in flight, a blanket optimistic-prefix filter
  wipes the offer's own not-yet-reconciled optimistic claim too — it has
  nothing to do with the unclaim operation, it just happens to share the
  item. Live-reproduced via a fetch-timing race in the browser (not
  guessable from the code alone): the sheet reverts to the "I'll bring
  it"/"I have a spare" split buttons — indistinguishable from the claim
  never having been made — for as long as the second RPC takes to resolve,
  which under real event-wifi conditions can be seconds, not the ~45ms this
  project's own network measured on a good connection. `r.claim_id` is
  already the RPC's own echo of `intent.claimId`, so exact-id filtering
  alone fully covers the one legitimate reason the blanket filter existed
  (unclaiming a claim whose own `claim_item` RPC hadn't resolved yet, so
  `myClaim.id` was still an optimistic placeholder) — the blanket version
  only ever added over-reach, never a case exact-id matching couldn't
  already handle.
- **A category edit through the item sheet's chips wrote correctly but the
  row stayed under its old category's heading until reload** —
  `wpt-category-change-not-persisting`, a live bug report from Simon at a
  real event: changed "Sharp knife" from Food to Kitchen, chip visibly
  highlighted Kitchen, closed the sheet, item still listed under "Food".
  Live-reproduced and confirmed with a direct DB read: `update_item` had
  already written `category = 'Kitchen'` — this was never a write bug.
  `lists/[listId]/page.tsx`'s `categorySections`/`personSections` (from
  `computeListViewState`) are a Server Component prop, computed once per
  render, and `GroupSections.tsx` used to render that static snapshot
  directly — unlike every other per-item field (status, claims, ...),
  which reaches the row live via `StoreItem`, a category edit changes
  *which section* a row belongs under, and nothing regrouped that
  reactively. `applyLiveCategories` (`src/lib/list-view.ts`) is the fix: a
  pure function, unit-tested without React, that regroups the same static
  sections against each item's live category (read off the trip store),
  the same shape `GroupSections` already used for `liveStatusById`'s live
  skipped-item re-sorting a few lines above it — mirrors
  `computeListViewState`'s own "drop the header once only one section
  remains" and active-category-filter rules so the live and
  server-rendered paths can't drift. The trip page's inline sole-list view
  (`SoleListSection`) needed no separate fix — it renders through the same
  shared `GroupSections`. **A parallel, un-fixed gap**: the category
  filter chips themselves (`GroupControls.tsx`'s `categoryNames`/
  `categoryCounts`, e.g. "Food · 1") are the same kind of static server
  prop and stay stale the same way until reload — lower-severity (a count
  label, not a row appearing lost) and left as a known follow-up rather
  than bundled into this fix.
- **Live sync across devices (live-sync Phase 3): Broadcast-from-database, not
  Postgres Changes.** Decided in the live-sync design
  — Postgres Changes fans out every DELETE on a table to every subscriber
  regardless of RLS (Supabase's own `realtime.apply_rls` can't evaluate RLS
  against a row that's already gone), which would leak the existence/timing
  of a delete on a personal list to the whole trip, defeating 0070's
  invariant with no configuration fix. Broadcast avoids this because the
  payload is authored by the RPC itself. Migration 0077 adds a single RLS
  policy on `realtime.messages`, gated by `can_read_broadcast_topic()` (in
  turn calling the existing `is_trip_member()`), admitting exactly two topic
  shapes: `trip:<trip_id>` (whole-group/subgroup lists) and
  `member:<trip_member_id>` (a personal list — mirrors `list_owner_visible()`
  exactly, via `list_broadcast_topic()`, migration 0077). Every Tier-1 RPC
  plus `delete_item` and `post_message` (migration 0078) calls
  `realtime.send()` to that topic with a client-supplied `p_mutation_id` for
  echo dedup, after first resolving the topic — `delete_item` resolves it
  *before* the row is gone, or the topic lookup would return null. Migration
  0076 adds `updated_at` (trigger-maintained) to `items`/`item_claims`,
  which is what lets the client tell an out-of-order broadcast apart from a
  fresher local write (`isStale()` in `trip-store.ts`). `TripStoreProvider`
  opens one channel per topic (`trip:<id>` always, `member:<selfMemberId>`
  when applicable) on mount and reconciles via `reconcileBroadcast`/
  `reconcileBroadcastMessage`, dropping any message whose `mutation_id`
  matches one this client dispatched itself in roughly the last 30s.
  **Adding a parameter to an existing RPC via `create or replace` is NOT
  exempt just because the new parameter has a default** — Postgres function
  identity is the argument *type list*; a trailing defaulted parameter still
  produces a second, ambiguous overload rather than replacing the original
  (migration 0079 exists solely to clean up ten of these that 0078 created
  this way — this is the exact hazard `migrations.md` already
  warned about, confirmed the hard way). Every topic this RLS policy admits
  is a new authorization surface reachable straight from the browser — treat
  a new topic shape with the same scrutiny 0070 gave `list_owner_visible()`.

## Offline

Pages you've visited are readable with zero signal (service worker in
`public/sw.js`: network-first with cache fallback — deliberately NOT
cache-first for `/_next/static`, because dev-server chunk URLs aren't
content-hashed and cache-first serves stale code all through development).
The one offline **write** is the packing-time tick on Mine:
`OfflineTickForm` wraps the plain server-action form, and only when
`navigator.onLine` is false does it queue the op in localStorage;
`OfflineProvider` drains the queue through the normal RPCs on reconnect.
Everything else simply requires signal — that's intentional scope.

**`offline-queue.ts` imports the supabase client dynamically, inside
`replayQueue`, and it must stay that way.** `OfflineProvider` is mounted in
the root layout, so a static top-level import puts the whole supabase-js
browser client — auth, realtime and postgrest, 63 KB compressed / 241 KB raw
— into the first load of *every* page, including the signed-out landing
page, which has no client components of its own and will never make an
authenticated request. Reading, pushing and collapsing the queue are pure
`localStorage` and need nothing; only an actual replay does.

**A page served from the service worker's cache is stamped with a "saved
copy" banner (`withStaleBanner`/`markAsStale`, migration-free, `sw.js`
only) — decided 2026-08-02, from a scout who trusted a cached
page's coverage numbers for a third of a session.** The banner is a raw
string rewrite of the cached HTML's bytes, not a client-side React change
— it has to work regardless of whether the underlying page hydrates.
**It's appended as the LAST child of `<body>`, not the first**: this app's
root layout (Next.js App Router) renders a hidden metadata-boundary `<div>`
as body's actual first child, and an earlier version that inserted the
banner there collided with it — React's hydration treated the banner as a
mismatched copy of that div and silently discarded it (confirmed live,
`throwOnHydrationMismatch`, the tree regenerated with the banner gone and
no visible error to a user). A trailing extra sibling sits after every node
React expects to hydrate, so it's adopted as inert extra markup instead —
verified live with no hydration error either way (a live fetch untouched,
a cache-hit stamped) before shipping. Only fires in the `catch` branch of
the navigate handler's `cache.match(request)` — a normal live fetch is
untouched, byte-identical to before this existed.
