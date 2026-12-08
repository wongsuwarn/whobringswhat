# Items: rows, sheet, quantities and quick-add

> **Covers:** the trip page's inline sole-list workspace, `AddItemForm`/quick-add and its banner, `ItemRow` status/avatar rules, the Needed→Committed→Packed rail, claim conversion, quantities (stepper, delta RPC, unset quantity), item dietary tags and photos, change attribution, member edit symmetry.
> **Read when:** before changing `ItemRow`, `ItemSheet`, `AddItemForm`, quantity or claim behaviour, or the trip page's sole-list view.

- **The trip page's sole-list workspace has the full list page's
  search/filter/category-person-grouping power inline, not just the item
  list** (Stage 1 of `wpt-sole-list-inline-filters`; Stage 2 — add-item,
  paste-a-list, templates, gear suggestions — deliberately not done, see
  below). `computeListViewState()` (`src/lib/list-view.ts`) extracts the
  full list page's filter/search/category/who computation and section
  grouping into one function called from both `lists/[listId]/page.tsx`
  and `(tabs)/page.tsx`, so "categorize this item set" has exactly one
  implementation. `SoleListSection` is a Server Component (not client —
  the client bits are the composed `GroupToggle`/`GroupControls`/
  `GroupSections` it renders) that keeps `GroupToggle` always visible
  above a closed-by-default `<details>` holding `GroupControls`, matching
  the constraint that a mobile visitor still sees the first item without
  scrolling past a chip wall. **That `<details>` must stay
  `open={hasActiveFilterState || undefined}`** (any of filter/category/
  who/query/selecting) — found live during this rollout: a plain
  `<details>` has no memory of its own, so a real navigation (a category
  chip, a search submit) silently re-collapsed the very controls just
  used. Bulk-delete's confirm step (`confirmBulkDeleteAction` redirecting
  to `?confirm=bulk-delete&items=…`) is handled inside `SoleListSection`
  itself rather than pulled into `computeListViewState` — it's
  `ConfirmDialog`-shaped state, not part of "categorize this item set",
  and duplicating ~15 lines of it was cheaper than a shared helper with
  one caller left on the full list page and one here.
  **Deliberately not built: a redirect from the old
  `/trips/[tripId]/lists/[listId]` URL to `/trips/[tripId]`.** Paste-a-
  list/templates/gear-suggestions are still Stage 2 and only exist on the
  full list page — including the *empty*-list paste/import row and template
  picker, the one screen a brand-new trip actually lands on (import is the
  first batch option because many people arrive with a list in Notes or a
  spreadsheet; templates follow it — see "A starter list has to be offered
  on an empty list" in `product-decisions.md`). `SoleListSection` carries a
  "Templates, paste a list & more →" escape-hatch link (both the empty-
  and non-empty-list branches) to the full list page for those — keep it
  until Stage 2 actually moves them onto the trip page, at which point the
  full list page (and this escape hatch) may finally be redundant for the
  sole-list case. **Add-item itself moved out of Stage 2** (Simon's
  observation: it's one of the most common, highest-value actions and was
  buried behind this exact navigation, plus — on the full list page — a
  scroll past the whole item list to a form ~1300 lines down). `AddItemForm`
  (`src/components/AddItemForm.tsx`) is the one implementation. On a
  non-empty list, both `SoleListSection` and the full list page use the same
  workspace order: coverage → controls → rows → compact add composer; an
  empty list keeps quick-add at the top because there are no rows to lead
  with. The existing first-contribution path is therefore a special
  gap-filtered *landing*, not a special composer position — it keeps the same
  rows-before-add order as everyone else. `FirstContributionPrompt` is the
  single short teaching movement and derives dismissal from the live
  store; the old account-wide layout aside is gone. It takes an explicit
  `return_to` —
  `addItemAction` (`lists/[listId]/actions.ts`) redirects there on both
  success and the retry-echo error path — matching `app-architecture.md`'s "server
  actions take an explicit return_to where the same control appears on
  more than one page" rule; without it, a failed add on the trip page's
  inline form would bounce to the full list page instead of back to where
  the user was. On success it also appends `?added=<name>`
  (Simon's feedback, 2026-08-01: the quick-add bar reset with no
  confirmation, so a user had to scroll to check the add actually worked),
  read by `AddedItemBanner` (`src/components/AddedItemBanner.tsx`), which
  `AddItemForm` renders right below itself — the project's first
  auto-dismissing transient-banner component, since the only prior idiom
  (`InviteLink.tsx`'s "flip to 'Link copied!'") lives entirely in a click
  handler and doesn't fit a value arriving via a server redirect. Renders
  the confirmation straight from the prop with no JS required (satisfies
  the no-JS invariant on its own — persists until the next navigation,
  same degrade as the `?imported=`/`?error=` banners it sits beside); with
  JS it auto-dismisses after 8s (Simon's feedback, 2026-08-02, lengthened
  from 4s to give room for the link below) and strips `?added=`/
  `?added_id=` via `history.replaceState`. Keyed on `added` at the call
  site so a second add while the banner is still showing remounts with a
  fresh timer instead of needing a synchronous `setState` inside the
  effect (which `react-hooks/set-state-in-effect` flags). The item's name
  is a link to `#item-row-<id>` (`added_id`, threaded alongside `added`
  the same way — `addItemAction` captures the newly-inserted row's id
  before its redirect) — `ItemRow.tsx`'s three `<li>` roots all carry that
  id. A plain fragment link works with no JS (native browser jump); with
  JS the click is intercepted to `scrollIntoView` and flash the row twice
  via `.animate-item-row-flash` (`globals.css`, a `bg-ok-soft` pulse,
  2 iterations). If the row isn't in the DOM (filtered out, different
  grouping, wrong page), the click quietly no-ops beyond the native jump —
  no crash, accepted v1 gap.
- **`AddedItemBanner` also names quick-add's silent self-claim, with a
  one-tap undo** (adversarial UX audit F-08, 2026-08-02). Quick-add always
  self-claims the new item (see "The `assign_to` dropdown was removed from
  quick-add entirely" above) with no visible sign of it — Simon kept that
  default but wanted it named where the user's attention already is, right
  after adding. `addItemAction` threads a third param, `added_claim_id`
  (the self-claim's own id, returned by `claimItem` in `src/lib/data/trips.ts`
  — that wrapper now returns `{ claimId }` instead of `void`, unwrapping the
  RPC's own `{item, claim}` jsonb), alongside `added`/`added_id`. When
  present, the banner shows "— you're bringing it." plus an "Undo" control
  reusing the existing `unclaimItemAction`/`unclaim` `EnhancedForm` path —
  no new RPC. **Whether to show the note/Undo is read off the live trip
  store (`useTripStore().lists`), not a local `useState` flag flipped in the
  Undo button's own `onClick`** — found live: a `setState` in a
  `type="submit"` button's `onClick` handler that conditionally unmounts the
  enclosing `<form>` (this block) can remove the form from the DOM before
  the browser's own "submit" event fires, silently swallowing the click
  before `EnhancedForm` ever dispatches the RPC. The click looked like it
  worked (the note visibly disappeared) but no request — optimistic or
  fallback — was ever made. Deriving `selfClaimActive` from whether the
  item's `claims` array still contains `addedClaimId` sidesteps the race
  entirely and, as a bonus, reflects an unclaim made any other way (e.g.
  from the item sheet) too; if the item hasn't reached the store yet (the
  staleness window in "Optimistic writes, Tier-1 only" in `live-sync-and-optimistic-writes.md`), it assumes
  the claim is still there since it was just made.
- **Row-level ownership + status labeling** (`ItemRow`'s `groupMode` prop,
  `src/components/ItemRow.tsx`). A settled commitment (no open gap, not
  still flagged `to_buy`) gets a visible status word instead of relying on
  tick-mark color alone. **The settled-state word is "sorted" for both your
  own packed item and someone else's committed one** (decided
  2026-08-02, reversing the split below) — a scanning user perceived "packed"
  and "covered" as two words for what looked like the same situation, with no
  way to know the difference exists or why, so the two collapsed into one.
  Only the *pending* state stays distinct: your own not-yet-packed item still
  reads "not yet packed" (there's no equivalent "not yet sorted" for someone
  else's item, since a committed-but-unpacked-by-them item already reads
  "sorted" from your perspective — you can't see their real pack status
  either way). The masking reasoning that originally produced two words is
  unchanged and still load-bearing, it's just no longer spelled out in the
  word choice: once packed status is masked to non-claimants (`items_visible`,
  PRs #29/#30) a non-claimant genuinely cannot tell "claimed" from "packed"
  apart, so the sr-only `statusLabel` also collapses both to "Sorted" — only
  the in-progress "Claimed" (own or others' uncommitted-to-settled state)
  stays separate. The masking is read straight off whatever `item.status`
  the data layer already handed down (`items_visible`'s `case` rewrites
  `packed`→`claimed` for non-claimants) — the row never re-derives who's
  allowed to see what. The primary action button text ("Mark it packed")
  and the sheet's in-progress "You're bringing N"/"X's bringing it"
  captions are deliberately untouched — those describe a real verb or an
  in-progress state, not this settled/done one.
  **Resolved** (decided 2026-08-02, closing the
  `wpt-packed-count-mismatch` gap: the header stat block reads "N of M
  sorted" instead of "packed" wherever the row itself could say "Sorted"
  — matching the row word rather than changing the count's math, since the
  header's own math was already internally consistent, just mislabelled.
  Every "N of M {verb}" header now branches on the same masking-possible
  condition `ItemRow`'s `showGroupInfo` uses (group-ness — more than one
  real packer — not narrowly household/subgroup existence):
  `SoleListSection.tsx` and `ListSubtitleLive.tsx` on `isGroupTrip`
  (`!isPersonal` too for the subtitle, since a personal list is never
  masked); the dashboard's `TripCard` in `src/app/page.tsx` on its own
  `isGroupTrip` prop. `OtherHouseholdRow.tsx` now always shows coverage,
  having dropped its old `!settingUp` literal-packed branch — another
  household's list is never the viewer's own packing fact, even while
  owner-until-joined lets them write to it (`progress.ts`'s
  `progressCount`/`progressLabel` now own this wording split app-wide; see
  the `listStats`/`covered` note further down for the fuller picture).
  `ListRow.tsx`'s old `hasHouseholds` prop
  (renamed `showGroupInfo`) had a real gap fixed alongside: it was fed
  `useSections` (`subgroups.length > 0 || personalLists.length > 0`) at
  its three "Everyone"/household/flat-list call sites in `(tabs)/page.tsx`,
  **The row's own visible "sorted"/"not yet packed" word is gone now too**
  (decided 2026-08-02, `wpt-drop-status-word-redundant`) — the tick
  mark's shape (checkmark vs hollow ring vs solid muted dot,
  `statusMarkStyle`) already carries the same information, so the trailing
  span in `line2Content`'s `settledCommitment` branch was pure repetition.
  `statusLabel`/`StatusMark`'s `sr-only` span is untouched — a screen-reader
  user still gets the exact same wording, since they have no tick shape to
  read at all. Removing the word can leave `line2Content` empty (no chip, no
  commitment list, no offer, no gap chip, no thread) — most commonly your own
  single-claimant settled item, where the chip only ever renders for
  `coveredByOthers`. `hasLine2Content` (same file) gates both wrapping
  `mt-1.5` divs so an empty settled row renders no dead line at all. **One
  non-obvious trap found live while building this**: `thread` is a non-null
  object even when it has zero messages — `TalkChip` itself returns `null`
  in that case — so `hasLine2Content` must check
  `thread.messages.length > 0`, not `Boolean(thread)`, or every item with an
  empty thread row grows a blank line under it again.
  **The avatar/name chip in this same line is unified around one rule**
  (decided 2026-08-02, `wpt-commitment-avatar-consistency`): never
  the viewer's own avatar (their tick/dot already says their status, same
  reasoning as the settled-state word above), and always an avatar + first
  name for exactly one *other* committer — regardless of pending vs. settled,
  numeric vs. unset quantity, or whether the viewer is also a co-committer.
  `otherCommitters` (`ItemRow.tsx`, commitments minus the viewer, deduped by
  member) is the one list every branch now reads from; more than one other
  committer still falls back to the avatars-only `AvatarCluster`. This fixed
  three branches that had drifted apart live: settled-numeric rendered
  nothing at all when the viewer was also a co-committer (`coveredByOthers`
  requires the viewer NOT be a claimant), settled-unset-quantity showed
  every committer including the viewer with no name at all
  (`AvatarCluster` is avatars-only), and the pending branch's per-committer
  chip list included the viewer's own "You're bringing it". Note
  `settledCommitment` (and therefore this whole branch split) keys off
  `itemHasGap`, not `item.status === "packed"` — a fully-committed-but-
  unpacked item is "settled" for this purpose, so "pending" here really
  means "still has an open gap", not "not yet packed".
  so a group trip with several shared lists but no subgroups and no
  personal lists fell to `useSections === false` and showed "packed" even
  though any of its members could mask another's status — now fed
  `isGroupTrip` directly, matching every other site. Solo trips are
  unaffected everywhere (never masked, so "packed" stays correct).
  `groupMode` ("category" | "person", default "category") controls whether
  a small avatar + first name sits in front of that word: a category
  section mixes claimants so the row carries its own chip; a person
  section already says whose items these are via its header, so the chip
  is dropped there and only the word remains. The chip only ever names a
  *single* other committer (`otherCommitters.length === 1`) — a split
  commitment ("need 4, Sophie 2 + Callum 2") doesn't collapse into one name
  cleanly, so those items keep the older per-claimant chip list
  (`"X's bringing it"`) and the amber partial-gap chip untouched instead of
  guessing which name to show. The settled status dot is solid
  (`bg-muted`), not the hollow-ring `claimed` look, precisely because a
  hollow ring reads as an empty checkbox waiting to be filled in — wrong
  for a settled state that isn't asking the viewer to do anything; the
  unclaimed/gap dot's own look is untouched. `groupItemsByPerson()`
  (`src/lib/items.ts`) takes an optional `currentMemberId` and labels that
  one bucket "You" instead of the viewer's own name, sorting on the real
  display name first so the relabel doesn't reorder sections.
- **The dominant avatar signal sits on line 1, bookending the tick/status
  mark, instead of stair-stepping diagonally onto line 2** (decided
  2026-08-02, from a Lavish mockup review). `ItemRow.tsx`'s
  `otherCommittersDominant` picks exactly one thing to promote: a settled
  single committer's plain avatar+name, a settled cluster, or — pending —
  the sole other committer's own claim chip; more than one pending
  committer promotes only a summary `AvatarCluster`, with the full
  per-committer chips still listed on line 2 (`showPendingCommitterDetailOnLine2`)
  since no single chip can represent a split commitment unambiguously. The
  coverage meter/unset-quantity tally that used to anchor line 1's right
  edge moved to line 2 to make room. `topRowRest` wraps its name/notes side
  and its badges+avatar side in their own `flex-wrap` container (not the
  outer row that also holds the tick mark) so a long item name colliding
  with a long committer name at narrow widths wraps the right-hand group
  onto its own line instead of overlapping — verified live at a true 390px
  viewport with an artificially long name. Every line-2 chip (pending/
  provisional/offer/gap) carries `h-6` so a text-only chip (the gap chip)
  sitting next to an avatar-bearing one doesn't read shorter — Simon's
  annotation on the original mockup.
- **Needed → Committed → Packed: one progression, one control** (decided
  in the item-status progression redesign). Replaces the item sheet's old 4-way status toggle and its separate
  "Who's covering it?" section with one `Rail` (`ItemSheet.tsx`) that derives
  its stage from claims, never from `items.status` alone — stage 2
  (Committed) `⟺ item_claims.length > 0`, stage 3 (Packed)
  `⟺ status === 'packed'` — the report's load-bearing rule, since reading
  commitment off `status === 'claimed'` inherited whatever drift the old
  "Needed" toggle could leave behind (a status flip with the commitment left
  in place). Four decisions: **D1** `items.to_buy boolean`
  (migration 0098) replaces the `need_to_buy` status value with an
  orthogonal flag, same family as `charge_state`/`pack_last` — never cleared
  on pack, filtered at read time (`i.to_buy && i.status !== 'packed'`, same
  pattern `residueStats.packLast` already used) rather than mutated;
  `need_to_buy` stays a legal (now-unused) enum label since Postgres has no
  cheap `DROP VALUE` and the shared linked project can't have a breaking
  change land mid-flight under whatever `main` still has deployed.
  `set_item_to_buy` is the new Tier-1 RPC (mirrors `set_pack_last`'s shape
  exactly); `bulk_update_items` gained a `to_buy` action; `import_items`
  reads `p_rows->>'to_buy'`; `claim_item`/`accept_offer`/`unclaim_item`/
  `set_item_status` are deliberately untouched — `claimed` isn't part of
  this decision. **D2** the sheet's "back to Needed" segment and the bulk
  bar's matching "Still needed" button are both gone outright — there is no
  non-destructive meaning for either; un-committing only ever happens
  through the named "I can't anymore" / "Remove X's" actions. **D3** the
  sheet's Packed control is gated to the item's own claimant
  (`mineIsTheCommitment`) — a non-claimant sees no primary button at stage
  2, matching the rule `ItemRow.tsx`'s tick control already enforced
  (`committedByOther`, itself now also derived from claims rather than
  `status === 'claimed'` for the same drift reason). This closed a real bug:
  a non-claimant could previously mark someone else's item packed with no
  confirmation, and the claimant would see a false "packed" they never set.
  **D4** the rail is purely presentational (inert rungs) — every transition
  is a real `<form>`, since forward moves are additive (insert a claim, set
  packed) and backward moves are destructive (delete a claim), which is
  exactly why this can't be a symmetric segmented control. Solo trips
  (`!showGroupInfo`) collapse to two rungs with no claim vocabulary —
  `unclaimed`/`claimed` both map to "still to pack", mirroring
  `ItemRow.tsx`'s own `statusMarkStyle`/`statusLabel`, which now both take a
  `showGroupInfo` param for the identical collapse. Skip (`not_needed`)
  moved out of the rail entirely into a quiet "Not this {noun}"/"Add it
  back" link beside Delete in the sheet header — the rail only ever shows
  the 2/3-stage progression, never a 4th "off the ladder" state. Read-only
  viewers (`canWrite === false`) get the rail with no controls at all,
  replacing what used to be a prose paragraph — confirmed live: joining a
  sample trip as a non-owner member and viewing another household's item
  shows the rail alone, no primary button, no branch row, no header
  edit/delete/skip icons. **Simon's addition, not in the original report**:
  a desktop-only, hover-revealed "I'll bring it" quick-claim on the compact
  row (`QuickClaimButton`, `ItemRow.tsx`) reuses the existing
  `claimItemAction`/`claim` `TickIntent` — no new backend work. It renders
  as a third sibling of the tick control and the row's link (never nested in
  either, same reason the tick control itself is a sibling — a
  `<button>`/`<form>` can't nest inside the row's `<a>`), `hidden sm:flex`
  plus `opacity-0 group-hover:opacity-100 focus-within:opacity-100` so it's
  reachable by keyboard focus as well as mouse hover, gated on
  `commitments.length === 0` so it never appears once anyone (including the
  viewer) has committed.
- **An existing claim can be converted between "I'll bring it" (commitment)
  and "I have a spare" (offer) — migration 0110, `convert_claim_kind`.**
  Gap reported by Simon: quick-add always self-claims a commitment, and once
  `myClaim` existed the sheet had no control that changed a claim's *kind*,
  only full withdrawal. `claim_item` is unique on
  `(item_id, trip_member_id, kind)`, so calling it again with the other kind
  for the same member/item would create a **second** claim row rather than
  convert the first — `convert_claim_kind` does the conversion as one atomic
  write instead: flips `kind` in place when no claim of the target kind
  already exists for that member/item, or — mirroring `accept_offer`'s own
  "fold an accepted spare into an existing commitment by summing" shape —
  merges into the existing target-kind row (sum quantities, delete the
  source row) when one does. Either branch ends in exactly one claim row of
  the new kind; verified directly against `item_claims`, including the merge
  branch (which the UI can't itself produce — reached in testing by manually
  inserting a same-member opposite-kind row via the service role first).
  Client wiring is the same shape every other Tier-1 mutation uses: a
  `convert_claim` `TickIntent` (`trip-store.ts`, optimistic-apply and
  reconcile mirror `accept_offer`'s claim-merge logic), a `dispatch` case in
  `TripStoreProvider.tsx`, and `convertClaimKindAction`
  (`lists/[listId]/actions.ts`) as the no-JS/fallback path. In `ItemSheet.tsx`
  the new "Change to a spare instead" / "Change to a commitment instead" link
  sits beside the existing quantity-stepper/unclaim row, gated on
  `showGroupInfo` (an offer isn't a concept solo/personal lists have — the
  split button that creates one in the first place is gated the same way)
  and `!isPacked` (D3 already gates the Packed control to a commitment
  holder, so a packed item's claim shouldn't be able to quietly become a
  spare underneath it — a deliberate scope line, not exhaustively tested
  against every packed-item edge case).
- **`quantity_needed` is edited inline in the sheet's title line, not on
  the standalone `/edit` page** (report §7.2). The old static `need N`
  badge is now a `−`/`+` stepper (`QuantityStepper`, `ItemSheet.tsx`) —
  two separate `<form>` submits, not one number input, so it still works
  with JS off and each tap is a discrete, autosave-safe change (unlike the
  free-text "+ New" category box, which stays behind an explicit Save).
  The "−" button clamps client-side at `max(1, committed)` and disables
  with an explanatory `title`/`aria-label` ("Can't go below N — already
  committed") rather than silently letting an over-shrink read as fully
  covered (`itemHasGap` only tests `committed < needed`) — a UI guard only,
  see the delta-RPC paragraph below for the real (server-side) floor. The
  standalone `items/[itemId]/edit/page.tsx` dropped its now-redundant
  quantity field but keeps name/notes — `updateItemAction` reads the
  item's current `quantity_needed` via `getItem` and passes it straight
  through, since a removed form field must not silently reset the column
  to 1.
- **The standalone `items/[itemId]/edit/page.tsx` is gone (Simon's
  feedback, 2026-08-02) — name and notes now edit inline in the sheet
  too**, via `ItemTitleEditor.tsx`. Category was deliberately left off:
  it already has its own "Edit details" chips. Whether the editor is open
  is **URL-driven (`?edit_item=<id>`), not local `useState`** — with the
  old `/edit` page gone there's no other no-JS path to this form, so it
  has to be reachable by a real link the same way `?rename=1` is
  elsewhere in the app (a first version of this got it wrong: a
  `useState` toggle has no server-rendered/no-JS equivalent once the
  fallback page it used to link to no longer exists — caught in review,
  see the no-JS invariant in `AGENTS.md`). `SheetProvider.tsx`
  carries `editingItemId`/`openEdit`/`closeEdit` as a second URL-synced
  slot alongside its existing `openItemId`/`openItem`/`closeItem` (same
  `pushState`/`popstate` mechanism, same `initialOpenItemId` seeding
  shape — `initialEditItemId` is seeded from each page's own
  `?edit_item` searchParam, read by both `lists/[listId]/page.tsx` and
  `(tabs)/page.tsx`, the two `<SheetProvider>` mount points). `ItemSheet.tsx`
  stays hookless — `editingName`/`editItemHref` are plain props, computed
  by `ItemSheetSlot.tsx` from `sheet.editingItemId`, mirroring how it
  already computes `returnTo` from `sheet.openItemId`. `ItemTitleEditor`
  itself is still a `"use client"` island, but only to intercept its
  pencil/Cancel links into `openEdit`/`closeEdit` the same way
  `SheetLink`/`SheetCloseLink` intercept the sheet's own open/close — the
  underlying `<Link href>` is real, so a no-JS click still lands on a
  fresh server render with `editingName` computed straight from
  `searchParams.edit_item`, exactly like a no-JS `?item=` open already
  does. Owns the whole name row (name, quantity control, pencil) plus
  the notes line beneath it, since the open/closed state has to gate
  both at once; `quantityControl` (QuantityStepper/UnsetQuantityControl,
  itself composing `EnhancedForm` client children) is computed
  server-side in `ItemSheet.tsx` and passed straight through as a prop,
  same pattern `EnhancedForm` already uses for its own `hidden` field
  bundle. The form itself is a plain `<form action={updateItemAction}>`,
  not `EnhancedForm` — same "free text must not autosave" reasoning as
  the "+ New" category box. `updateItemAction` now resolves its redirect
  via the shared `landing()` helper (an explicit `return_to`, same
  convention every other sheet action already follows) instead of a
  hardcoded list-page URL, so saving lands back on the still-open sheet.
- **The stepper's "−"/"+" buttons apply a signed delta server-side
  (`adjust_item_quantity_needed`, migration 0109) — they do NOT compute or
  send an absolute next value.** Fixes a confirmed data-loss bug
  (adversarial UX audit, main-chain F-16): the buttons used to send
  `needed ± 1` computed from the client's own possibly-stale local copy of
  `needed`, via the general-purpose `update_item` RPC — so two people
  pressing "+1" within the same realtime-broadcast latency window could
  see the second press silently overwrite the first's result instead of
  composing (`3 +1 +1` landing on 4, not 5). The new RPC does
  `quantity_needed = greatest(floor, quantity_needed + p_delta)` inside a
  single `UPDATE` statement — safe under Postgres's normal
  concurrent-`UPDATE` handling (a second concurrent writer blocks on the
  row lock, then re-evaluates against the first writer's already-committed
  value via EvalPlanQual), which is what makes two concurrent "+1"s
  compose to +2 regardless of read/write interleaving. `update_item`
  itself stays absolute-value-only (renames, category edits, "Set a
  number"/"Not sure how many" all legitimately mean "set it to exactly
  this") — this is a new, narrow RPC for the one caller that means "add N
  to whatever it currently is," same one-RPC-per-capability convention as
  `set_pack_last`/`set_item_to_buy`. Client wiring: a new `quantity_delta`
  `TickIntent` (`trip-store.ts`) alongside the existing absolute-value
  `quantity` kind (still used by "Set a number"); `TripStoreProvider.tsx`
  dispatches it straight to the RPC; the no-JS fallback is
  `adjustItemQuantityNeededAction` (`lists/[listId]/actions.ts`), separate
  from `setItemQuantityNeededAction` (kept for "Set a number"). The
  stepper's hidden field is a fixed literal delta (`-1`/`1`) per form
  instance, not derived from live `needed` state, so — unlike the old
  `quantity` kind — it does NOT need `EnhancedForm.tsx`'s
  `TOGGLE_FIELD_NAME` fallback-race guard.
- **`quantity_needed` is optional (migration 0101)** — decided, the
  Picnic-blanket case: a big group often doesn't know how many blankets it
  needs, but people should still be able to say "I'll bring one" and watch
  the count grow with no target declared. `items.quantity_needed` is
  nullable; `template_items.quantity_needed` deliberately stays `not null`
  (a template is a curated, explicit list) — every write path that copies an
  `items` row into `template_items` (`save_list_as_template`,
  `publish_list_as_template`) must `coalesce(quantity_needed, 1)`, or an
  unset source item fails the insert outright. Null semantics live in
  `itemHasGap`/`isFullyCovered` (`src/lib/items.ts`) alone: unset with zero
  commitments is still a gap (same dashboard/digest/amber-dot treatment as a
  numeric one); the *first* commitment closes it, since there's no target
  left to fall short of — every other reader (SQL included) must go through
  those two functions rather than comparing `quantity_needed` to a number
  itself. Two anon-granted RPCs duplicate this coverage math in raw SQL for
  their own `gap_count` (`preview_trip_by_token`, `resolve_member_invite_token`)
  and one founder-only ops function does too
  (`ops_activation_funnel`'s "first gap closed" stage) — all three were
  rewritten in 0101 to match; a future change to the null-gap rule has to
  chase down these copies too, not just `itemHasGap`.
  `update_item` gained `p_unset_quantity boolean default false` — the
  integer sibling of `p_borrowed_from`'s empty-string-clears/null-leaves-
  alone convention (0088): an integer column has no spare sentinel value, so
  explicitly clearing `quantity_needed` needs its own flag rather than
  overloading `p_quantity_needed = null`, which still means "leave
  unchanged" (`coalesce(p_quantity_needed, quantity_needed)`), same as
  before. Every read-modify-write caller (category chips, `borrowed_from`,
  the standalone edit page) just passes the item's current value — numeric
  or null — straight back with `p_unset_quantity` left at its default; only
  the dedicated "clear it" action/tick kind sets it `true`. UI: the sheet's
  `QuantityStepper` grew a "Not sure how many" link beside the stepper
  (`setItemQuantityUnsetAction`, a new `quantity_unset` `TickIntent` kind in
  `trip-store.ts`/`TripStoreProvider.tsx`) — deliberately not the "−"
  button, which has its own distinct floor-at-committed meaning; an unset
  item renders `UnsetQuantityControl` instead, with a "Set a number" link
  that seeds `max(1, committed)` rather than a bare 1. `ItemRow.tsx` drops
  the meter for an unset item and shows a tally instead (group-only,
  `showGroupInfo`-gated like the meter it replaces).
  **Reversed by a later decision (2026-08-01, the "memorial park
  picnic" event): a claim on an unset item can itself be for more than one
  (`unset_quantity_claim_tally`, `src/lib/items.ts`'s `unsetQuantityTally`),
  and once someone's quantity exceeds 1 the tally must show the combined
  unit total, not a plain headcount** — the original "counts distinct
  committers, never summed quantity_claimed" rule above was right for a
  plain per-person commitment but wrong once one person can bring several;
  `unsetQuantityTally` falls back to the old "N bringing it" phrasing only
  when units and committers still agree (the common one-each case), and
  reads "N being brought" / "N being brought (M people)" once they diverge.
  The quantity `<select>` in `ItemSheet.tsx` (both the initial claim and the
  later "Update" edit) used to be gated on `needed !== null && needed > 1`,
  hard-coding an unset claim to quantity 1 with no way to say "I'll bring
  2" — the gate is now `needed === null || needed > 1`, with a fixed
  `UNSET_QUANTITY_RANGE` (6) standing in for the numeric `needed` that
  `qtyOptions()` would otherwise need. `MineRow.tsx`'s per-claimant note
  gained the equivalent "Bringing N" case for an unset item (previously
  only showed "N of the M" against a numeric target). Coverage/gap
  semantics are unchanged — the first commitment still closes an unset
  item's gap regardless of its quantity, verified by the existing
  `itemHasGap`/`isFullyCovered` tests plus new ones for
  `unsetQuantityTally` in `src/lib/items.test.ts`.
  **`ItemRow.tsx`'s line-2 "settled commitment" treatment for an unset
  item shows every current committer, not just one.** That line-2 logic
  predates the tally and was built for a numeric target, where a split
  commitment ("need 4, Sophie 2 + Callum 2") genuinely can't collapse
  into one unambiguous name/avatar — so it only ever showed a chip when
  there was exactly one *other* committer, falling back to a bare status
  word otherwise. Reusing that same gate for an unset item (`showUnsetTally`)
  produced the inconsistency Simon reported live: a solo committer got
  a named avatar, but two-or-more committers on the same kind of item got
  no avatars at all, even though the tally badge right next to it already
  names how many people are bringing it. An unset item has no numeric
  target to split, so there's no ambiguity to avoid — it now always
  renders every commitment's member (deduped by `trip_member_id`,
  viewer included, no special-casing "You" — same as the trip header's
  own `AvatarCluster` in `(tabs)/layout.tsx`) via `AvatarCluster`
  (`src/components/Avatar.tsx`) alongside the settled status word. The
  numeric case (`soleOtherCommitter`/the per-claimant chip-list fallback)
  is untouched — this only branches on `showUnsetTally`.
- **Item-level dietary tags (migration 0102) are a different, parallel
  concept from the person-level `dietary_tags` table** (0001_init.sql:169,
  `add_dietary_tag`/`delete_dietary_tag`, free text, a trip member's own
  needs, surfaced on People/Meals). This one tags a food *item* with which
  attributes it satisfies/avoids — decided 2026-08-01. A plain
  `items.dietary_tags text[] not null default '{}'` with a closed-set check
  constraint (`DIETARY_TAGS` in `src/lib/items.ts` — vegan, vegetarian,
  nut-free, dairy-free, gluten-free; extend both together), not a satellite
  table: the vocabulary is small and fixed and a multiselect naturally saves
  the whole set at once, so a join on every item read would buy nothing.
  `set_item_dietary_tags` is the one Tier-1 RPC (full replace, same jsonb
  `{item}`/broadcast shape as `set_item_to_buy`) — never confuse it with the
  person-level RPCs. Offered on the item sheet only when
  `isFoodCategory(item.category)` (`src/lib/items.ts`) — a case-insensitive
  exact match against "food", since categories are free text with
  suggestions and not a fixed taxonomy (a category typed "Foods" or
  "Snacks" won't trigger it — an accepted v1 limitation, not fuzzy-matched
  on purpose). Each chip is its own instant-toggle `EnhancedForm`/
  `TickIntent` (`kind: "dietary_tags"`, same shape as the category chips),
  not a checkbox-list-plus-Save, so tapping "Vegan" saves immediately.
  `ItemRow.tsx`'s badges deliberately skip the `!dimmed && status !==
  "packed"` gate `BasketIcon`/pack_last use — a dietary tag is a
  safety-relevant fact about the item, not workflow state, so it stays
  visible on a packed or skipped item too. Icons are original stroke
  glyphs in this file's own visual language (`icons.tsx`), not the real
  trademarked certification marks. Not wired into `AddItemForm` at
  creation time — same add-then-editable-from-sheet precedent as category
  assignment — and not shown on `MineRow.tsx` (the Mine tab is a different,
  personal-claims view; only the list row was in scope). **Rendered at
  `h-5 w-5` (20px) with per-tag colour, not a flat `text-muted`** (Simon's
  feedback, 2026-08-02) — at the original 14px flat-grey the three
  "shape with a slash through it" icons (nut/dairy/gluten-free) were hard
  to tell apart at a glance. `DIETARY_TAG_COLORS` (`src/lib/items.ts`) is
  the shared per-tag hex map, a blue→rose spread (205°–325°) deliberately
  outside the app's semantic palette (slate = identity, ok = green, amber = rust,
  danger = red); both `ItemRow.tsx`'s badges and `ItemSheet.tsx`'s dietary
  chips import it, and `IconProps` (`icons.tsx`) carries an optional
  `style` so colour can reach the five dietary SVGs without touching any
  other icon's signature. In the sheet, a selected (slate-filled) chip
  keeps a plain white icon — the per-tag colour only applies unselected,
  so the slate fill stays the one "yes" signal.
- **An item-level photo (migration 0111) is a different, independent
  concept from the gear-photo feature** (`person_gear.photo_path`/
  `photo_url`, 0052, `GearPhotoUpload.tsx`). That one is durable and
  cross-trip, keyed by (claimant, name), gated on `is_gear` because a
  one-off item has no durable gear-catalog row to attach a photo to.
  `items.item_photo_url`/`item_photo_path` (same mutual-exclusivity check
  as person_gear's pair) is a plain fact about this item instance — any
  item, gear or not, settable by any list writer (`set_item_photo`, gated
  on `can_write_list()`, not claimant-only). `ItemPhotoUpload.tsx` is a
  deliberate copy of `GearPhotoUpload.tsx`'s resize/upload/orphan-cleanup
  shape, not a prop variant of it — that component's `itemId`/
  `personGearId`/`personKey` branching exists only to pick between two
  person_gear-shaped RPCs, which has nothing to do with this feature.
  Both upload into the same public `gear-photos` Storage bucket under a
  distinct `item/<item_id>/` prefix (vs the existing `<person_key>/`
  one), with its own delete policy scoped to `can_write_list()` on the
  path's item id rather than a person-key match. Wired into `ItemSheet.tsx`'s
  "Edit details" disclosure gated on `canWrite` only, entirely independent
  of the existing gear-photo block a few lines below it (still gated on
  `item.is_gear && myClaim?.kind === "assigned"`, untouched).
- **The add-item form's quantity field is a personal claim quantity when
  assigning, a group target otherwise — never both at once (migration
  0103).** Decided (2026-08-01), also from the "Memorial Park,
  Chingford" picnic event: typing "2" while also selecting "I'll bring it"
  used to set `quantity_needed = 2` (a stated group requirement, "needs 2")
  when the user meant "I'm personally bringing 2" (a personal contribution —
  others can still bring their own and the group keeps count). Those are
  different claims and must not be conflated. `addItemAction`
  (`src/app/trips/[tripId]/lists/[listId]/actions.ts`) now branches on
  whether `assign_to` is set: if it is, the typed quantity (default 1)
  becomes that person's `item_claims.quantity_claimed` via `claimItem` — no
  longer the hard-coded `1` it used to pass — and the item is created with
  `quantity_needed` left unset (`add_item_to_list` gained
  `p_unset_quantity`, same shape as `update_item`'s from 0101, requiring the
  same drop-first treatment since it's a new parameter). If `assign_to` is
  left "Nobody yet", behavior is exactly as before 0103: the typed number
  becomes a real `quantity_needed` target. Solo trips are unaffected — the
  group-only quantity input is already gated on `isGroupTrip`. UI:
  `AddItemQuantityAssign` (`src/components/AddItemQuantityAssign.tsx`) is a
  small client island pairing the quantity input with the `assign_to`
  select so the input's label can react live ("How many needed" / "How many
  you're bringing" / "How many they're bringing") — without JS both fields
  still submit correctly since the routing above is entirely server-side,
  just without the label updating live. Moved to sit together as one row in
  `AddItemForm.tsx` (previously quantity sat inline with name/category/
  submit and assign_to was a separate row below) since the two fields now
  share one meaning and read better paired. The label is real visible text
  next to the input, not only an `aria-label`/`title` tooltip — a first pass
  shipped tooltip-only and Simon's own words were "it doesn't say
  that, it just has a number."
  **The `assign_to` dropdown was removed from quick-add entirely (decided
  2026-08-02) — quick-add now ALWAYS self-claims, with no visible
  choice.** The earlier default-to-yourself version (now in
  `docs/history/agents-md-history.md`) was still one extra tap and one more thing
  to read on the form that's used more than any other in the app; Simon's
  reasoning was that quick-add is used 99% of the time to mean
  "I'm adding this and I'll bring it," so the dropdown was friction, not a
  real decision point, for the common case. `AddItemQuantityAssign`
  (`src/components/AddItemQuantityAssign.tsx`) dropped the `<select>` and
  `assignableMembers`/`addAssignToParam` props outright — it now renders
  only the quantity input (a bare "QTY" label, no per-target caption, since
  there's no longer a live choice for the label to react to) plus a hidden
  `assign_to` field hardcoded to `currentMemberId`. `addItemAction` needed
  no server-side change — `resolveAddItemQuantity` already routed a typed
  quantity to the adder's own claim whenever `assign_to` was set; this just
  makes that unconditional instead of dropdown-driven. **At narrow widths,
  quick-add now defaults to only Item name + Add** (founder review,
  2026-08-03); Category and Qty sit in a native, closed-by-default Details
  disclosure below that capture row. This is progressive HTML, not a client
  toggle, so both fields remain reachable with JavaScript off. At `sm:` the
  existing inline name/category/qty/Add composition is unchanged. The two
  responsive compositions are separate, mutually-exclusive forms rather
  than duplicate inputs in one form: CSS-hidden controls still submit, so
  putting both copies under one submit button would send conflicting values.
  **This changes what's visible by default but removes no capability**:
  handing an item to someone else, or stating a real `quantity_needed` target
  with nobody assigned, still works via the item sheet's existing "Hand it
  to someone else" and "Set a number"/"Not sure how many" controls.
  The desktop layout keeps the eventual `wpt-quickadd-qty-align-fix` (#201)
  intact after #184/#189/#197/#199: every column owns its `[label, field]`
  pair, `AddItemQuantityAssign` renders "Qty" directly above its own input,
  and non-labelled columns use a matching-height `invisible block` spacer.
  Do not move Qty onto a separate `justify-between` caption line again — it
  cannot know the input's horizontal position and previously landed the
  label over Add.

- **Quiet per-item change attribution (migration 0118)** — decision,
  adversarial UX audit F-15: any member could restructure the plan (rename,
  re-category, requantify, re-note) with zero visible attribution. Scoped
  deliberately narrow, not a global feed or an audit log: `items` gained
  `last_changed_by`/`last_changed_at`/`last_changed_field` (nullable — an
  unedited item shows nothing), one fact overwritten on every qualifying
  edit, never a history. `last_changed_field` is a closed set (`name`,
  `category`, `quantity`, `notes` — `src/types/models.ts`'s
  `ItemChangeField`) so the UI can say *what* changed ("Nadia changed the
  quantity to 3"), not just who; when more than one of the four changes in
  one call the priority is that same listed order. Populated inside the RPC
  itself by comparing the old row to the updated one — `update_item`,
  `adjust_item_quantity_needed`, and `bulk_update_items`'s `'category'`
  branch are the only writers (grep confirmed these are the only paths that
  touch name/category/quantity_needed/notes on an *existing* item; every
  other Tier-1 RPC — status, claim, charge, pack_last, to_buy, is_gear,
  dietary_tags, photo, borrowed_from, for_member — is out of scope on
  purpose, since claim/status changes are already attributed via the
  claimant's own avatar/name). `items_visible` (0081/0084) passes the three
  columns through explicitly. `isNotableChangeAttribution`/
  `formatChangeAttribution` (`src/lib/items.ts`) are the single source of
  whether/how this renders — never read the three raw fields in a
  component. The suppression rule: nothing shows if `last_changed_by` is
  the item's own `created_by` or is any current claimant (any kind) —
  otherwise every self-edit or "I'm bringing it and I also fixed the
  spelling" would show a pointless "you changed this" note. Rendered as one
  quiet line in `ItemSheet.tsx` (below the title, resolved through the
  already-masking-safe `allMembers` prop — a dependent's `last_changed_by`
  name is never read raw). `next_time_notes.created_by` already existed
  (0008) and just needed surfacing — `(tabs)/page.tsx`'s `memberById`
  (already masking-safe, same map every other name lookup on that page
  uses) resolves it into an "— Nadia" suffix on each note.
- **A joined member's write capability is already close to full symmetry
  with the owner's — the gap was discoverability, not permission**
  (UX audit of the main chain, 2026-08-02).
  Live re-verification as a joined (non-owner) member found rename (item
  and list) and list scope already surfaced by a visible pencil/link, not
  buried — those had already been fixed by other work landing the same day.
  The one control genuinely still hidden was re-categorising an item: the
  `categorySection` chips (`ItemSheet.tsx`) sat inside the same "Edit
  details" `<details>` as charging/pack-last/gear/borrowed-from/photo, a
  disclosure collapsed by default with no hint of what's inside. Category
  moved out to render always-visible (still `canWrite`-gated) right after
  the progression rail, ahead of "Edit details" — chosen over restyling
  "Edit details" itself because category is a fact every item already has
  and any member might reasonably want to fix, unlike the other five
  attributes in that disclosure, which are real per-item state most items
  never set and which correctly stay folded (that disclosure's own
  auto-open-if-already-set rule is unchanged). Deliberately did not touch
  Claim/Pack button styling or `AddItemForm`'s just-shipped mobile-wrap
  layout (`wpt-quickadd-mobile-wrap`) — both were re-checked live and found
  already adequately discoverable.
