# Product decisions already reasoned through

> **Covers:** settled product rules (sorting, claiming, quantities, lifecycle, grouping, dates, naming, postcode/weather, progressive disclosure, solo vs group, templates, trust copy, account deletion, member removal, gear suggestions) and the legal pages.
> **Read when:** before redesigning a flow, changing claim/coverage maths, or touching `/trust`, `/privacy` or `/terms`.

These are **findings, not commandments**. Each came from a real usability
problem hit while using the app, so they're worth knowing before you redesign
around them — but the UI layer is open, and a better answer to the same problem
is welcome. What matters is that the underlying problem stays solved.

- **Items sort alphabetically by name, not manually.** Decided: the
  item sheet used to offer up/down arrows (`moveItemAction`/`move_item` RPC)
  to reorder within a category/person section, but that write was a plain
  server action ending in `redirect()` with no optimistic paint — every move
  reloaded the page and darkened/blurred the list underneath. Rather than
  wire "move" into `TickIntent` (`src/lib/store/trip-store.ts`), reordering
  was removed outright in favour of `byName()` (`src/lib/data/trips.ts`,
  replacing the old `bySortOrder()`), composed with the existing
  `sortSkippedLast` (`src/lib/items.ts`) so skipped items still sink to the
  bottom of their bucket, just alphabetically within it now. `items.sort_order`
  and the `move_item` RPC are left in the schema unused for display — only
  `template_items.sort_order` (see "Templates carry item order" below) still
  drives an ordering.
- **Packing implies claiming.** Marking an unclaimed item "packed" or "to buy"
  records the actor as claimant in the same gesture. Otherwise an item can be
  packed with nobody bringing it — packed in whose bag?
- **Charging is a property of an item, not a kind of list.** A "To charge"
  list forces the same object to be entered twice and multiplies by household.
  It's a nullable `charge_state` on `items`, surfaced as a filter on the list
  it belongs to.
- **Claiming has two flavours** — "I'll bring it" (a commitment) and "I have a
  spare" (an offer). They read differently to the group and must stay visually
  distinct — and they **count differently**: only commitments close a coverage
  gap (`itemProgress` in `src/lib/items.ts` is the single source of that
  math). An offer is a question; `accept_offer` is how the group answers it,
  converting the offer into a commitment by the same person.
- **Claims carry quantities.** "Need 3, I'll bring 2" is first-class: the
  sheet asks how many when `quantity_needed > 1`, and `set_claim_quantity`
  edits it later. A skipped item is never a "gap" no matter what the claim
  math says — **a packed one still can be** (decided 2026-08-02,
  adversarial UX audit F-12, migration 0116): packing a partial commitment
  ("need 4, 2 covered, claimant packs their 2") only closes the claimant's
  own share, so `itemHasGap`/`isFullyCovered` (`src/lib/items.ts`) keep the
  remaining 2 an open gap until `committed >= needed`, same as an unpacked
  item. A *fully*-committed item marked packed still closes as before, and
  an unset-quantity item (`needed === null`) is entirely unaffected — packing
  implies claiming, so a packed unset item always has `committed >= 1` and
  was never reachable by the old "packed is never a gap" shortcut anyway.
  This math is duplicated in raw SQL in `preview_trip_by_token` and
  `resolve_member_invite_token` (both anon-granted, computing their own
  `gap_count`) — kept in sync by the same migration; `ops_activation_funnel`'s
  "first gap closed" stage needed no change, since its own math
  (`committed >= quantity_needed`) never looked at `status` to begin with.
  A future change to this rule has to chase down those two SQL copies too,
  not just `itemHasGap` (confirmed empirically: a third, brand-new copy on
  `list_preview_items.has_gap`, added by an in-flight sibling migration this
  one had to rebase on top of, already matched the new rule by accident —
  it derives status from `items_visible`-style masking, which collapses
  `packed`→`claimed` for any anonymous/non-claimant caller, so it never had
  a packed-specific branch to get wrong in the first place). On the row
  (`ItemRow.tsx`), a packed-but-partial item's tick keeps its checkmark but
  swaps to the amber "gap" ring instead of solid green (`markGap`, which
  reads the general `gap` flag instead of the uncommitted-only `gapDot` once
  `status === 'packed'`), and the pre-existing "N more needed" chip
  (`gap && committed > 0`) fires automatically since it already keyed off
  `itemHasGap`. On the sheet's rail (`ItemSheet.tsx`), `partial` extends from
  stage 2 to also cover stage 3 (Packed), so the last rung renders the same
  hollow ring stage 2 already used, and rung 2's caption falls back to
  "N of M covered" instead of claiming "You're bringing it". `listStats`
  now keeps two deliberately separate counts: `covered` (`!itemHasGap`) for
  every shared group-list/dashboard headline, and `done` (truthfully packed)
  only for solo/personal checklists. A packed-but-partial item contributes to
  neither and remains a gap. Dashboard personal readiness is a separate
  viewer-only "N of yours still to pack" fact; another member's Mine view
  describes only what is on their plate, never how much they have packed.
- **The lifecycle doesn't end at departure.** Mid-trip lessons go in
  `next_time_notes` ("we should have brought a mallet", captured in the
  moment); after `end_date` the trip page leads with wrap-up — gear that
  crossed households (group-list claims) gets a returned checkbox
  (`set_claim_returned`) — and `clone_trip` starts the next trip with the same
  crew, households and lists, open next-time notes carried forward, and
  every `assigned` commitment ("I'll bring it", never an `offer`) carried
  forward too, as a
  **provisional** claim (decided 2026-08-02, F-04, migration
  0114/0115) — `item_claims.provisional boolean`, not a third `kind` value
  (that enum's two values carry real meaning elsewhere — see "Claiming has
  two flavours" below). A provisional claim is a real `assigned` row;
  `itemProgress`/`itemHasGap`/`isFullyCovered` (`src/lib/items.ts`) exclude
  its quantity from `committed`, so the item still reads as an open gap
  everywhere (list count, "Needs someone" filter, the share digest) until
  the claimant either confirms it (`confirm_provisional_claim`, ownership
  check mirrors `convert_claim_kind`'s) or withdraws it (`unclaim_item`,
  unchanged — it's still a real claim row). `clone_trip` builds an
  `_item_map` (old_id/new_id) alongside its existing `_sg_map`/
  `_member_map`/`_list_map` temp tables to know which new item a carried
  claim belongs to; a claim whose `trip_member_id` has no `_member_map` row
  is silently skipped (shouldn't happen, since every member is copied, but
  defensive). A cloned item picking up a provisional claim also gets
  `status = 'claimed'` (mirrors `claim_item`'s own "claiming an unclaimed
  item flips its status") — the coverage exclusion, not the status column,
  is what keeps it reading as a gap. UI: `ItemSheet.tsx` shows "You brought
  this last time — still bringing it?" with a Confirm action, visually
  distinct from both an ordinary commitment and an `offer` (dashed ring);
  `ItemRow.tsx`'s pending-state chip for another member's provisional claim
  reads "X brought this last time" in the same amber/dashed treatment
  rather than the ordinary green "X's bringing it" chip. Wired through the
  same Tier-1 optimistic path as every other item mutation (a
  `confirm_provisional` `TickIntent`, `src/lib/store/trip-store.ts`/
  `TripStoreProvider.tsx`). Gear borrowed from someone **outside
  the trip entirely** (a neighbour, a friend) has no `trip_members` row for a
  claim to attach to, so it isn't folded into claims/households: `items`
  carries a plain optional `borrowed_from text` / `borrowed_returned_at`
  annotation instead (0088), set from `ItemSheet`'s "More" section and
  toggled via `set_item_borrowed_returned` (mirrors `set_claim_returned`'s
  shape). The Wrap-up section (`(tabs)/page.tsx`) merges household crossings
  and borrowed-from-outside items into one `returnRows` list rather than two
  headed sections — this is what makes it work on a **solo** trip, which has
  no households to cross gear between but can still have borrowed gear to
  return. `update_item` gained `p_borrowed_from`: `null` (the default) means
  "don't touch" so the main edit form and category chips — which never pass
  it — can't silently wipe it; an explicit empty string clears it, same
  convention as `p_notes`.
- **Assignment is claiming on someone else's behalf**, scoped to the list:
  you can assign within your own subgroup or the whole group, never into
  another household's list.
- **Categories are free text with suggestions**, drawn from what's already used
  on the trip, so "Kitchen" and "Cooking" don't fork. Not a fixed taxonomy.
- **A list can be viewed grouped by category or by person, never both at
  once.** `?group=person` on `lists/[listId]/page.tsx` mirrors category
  grouping exactly but keyed on claimant: a section per member with ≥1 claim
  (commitment or offer) on the list — never an empty section for someone
  with nothing claimed — plus a `Needs someone` bucket for anything with zero
  *commitments* regardless of any offer (an offer never closes a gap, so it
  never rescues an item out of that bucket). A split commitment ("need 4,
  Sophie 2 + Callum 2") legitimately renders under both people's sections,
  each row showing that person's own claim (`ItemRow`'s existing per-claimant
  chips already do this — no changes needed there). Gated on
  `showGroupCoordination` (not `isGroupTrip` alone — a personal list never
  gets this toggle) and on there being more than one non-empty person bucket,
  the same reasoning `showCategoryHeaders = byCategory.size > 1` uses.
  Deliberately no contribution-comparison visual (a shared coverage bar or
  per-person piles) — floated during design and rejected as reading like a
  leaderboard, against the "descriptive, never prescriptive" coverage rule
  below. `urlFor()`'s `over` object is the one place a new URL param like
  `group` has to be threaded through, or it silently drops the moment any
  other chip is touched. The grouping computation itself is
  `groupItemsByPerson()` (`src/lib/items.ts`), reached via the shared
  `computeListViewState()` (`src/lib/list-view.ts`, see the trip-page
  inline-filters entry above) from both this page and the trip page's own
  inline sole-list view (`SoleListSection`, the screen a group trip/event
  with exactly one shared list and no subgroups renders items on
  directly) so the two match by construction — including category
  headers, which that inline view now shows too once there's more than
  one category (it used to never show them; that omission is gone as of
  the same rollout). On that page specifically, the item sheet's own
  `sheetBase` and each row's tick-form `returnTo` must carry
  `?group=person` whenever it's active, or closing the sheet (a pushState
  close, not a fresh server render) or a no-JS tick silently drops back
  to Category — the same
  "thread it through every returned URL" hazard `urlFor()` already has on
  the full list page.
- **A trip can be dated as vaguely as it honestly is.** "Same again next year?"
  gets asked the week a trip ends, long before anyone has picked dates, and
  demanding a start and end at that moment is the difference between a trip
  that gets created while the enthusiasm is there and one that never does.
  `trips.date_precision` is `'day' | 'month' | 'year'`; the span is *always*
  stored for real (a July trip runs the 1st to the 31st, a 2027 trip Jan 1 to
  Dec 31), so ordering, past/upcoming and every date comparison keep working
  untouched. Precision only governs rendering ("July 2027", "dates TBC") and
  stops us inventing a countdown to a day nobody chose — a month/year trip is
  never "happening now" either, since nobody is on a year-long camping trip.
  The wrap-up screen's clone form opens on "Just the year" for this reason.
- **A trip names itself if you let it.** `trips.location` is optional free
  text and deliberately vague-friendly ("somewhere in the Peaks"), and
  `suggestTripName()` (`src/lib/trip-name.ts`) turns location + type into
  "Lake District camping". The date only joins the name when there's neither
  a location nor a type to fall back on ("Event July 2027") — otherwise it's
  dropped, since the header's own date line sits right underneath and
  repeating it there would just be noise. The name field is optional on every
  form that sets it — leave it blank and it's derived, clear it later and
  it's re-derived, type over it and yours wins ("Aaron's stag do"). Naming a
  trip is a small blocker at exactly the wrong moment. Location renders in the
  subline only when the name doesn't already contain it, so an auto-named
  trip doesn't say "Lake District" twice. Which name it is, is *recorded*
  (`trips.name_is_auto`) rather than guessed from a substring test — that
  test can't tell "St Ives" from "St. Ives", nor our name from one the user
  typed that happens to mention the place. The flag also lets an auto name
  **follow** its details: change the year or pin down the location and the
  name updates, until someone types their own and takes ownership. The edit
  form therefore leaves the name box empty (current name as placeholder)
  while it's ours, so saving after only changing the dates doesn't silently
  claim it.
- **A postcode is `location`'s precise opposite, not a replacement for it.**
  `trips.postcode` (0038) is optional and deliberately *does not* overlap
  `location`: location is vague and feeds naming ("somewhere in the Peaks"),
  a postcode is a point you drive to and never touches `suggestTripName`. It
  earns its place the moment households are driving to a destination — it
  powers a "Directions" link (`mapsDirectionsUrl`, `src/lib/maps.ts`) in the
  trip header and the solo list header — and powers the weather strip
  (`src/lib/weather.ts`, below). Stored uppercased/trimmed ("la22 9pz" →
  "LA22 9PZ"), otherwise unvalidated (an almost-right postcode still helps
  someone find the place). Because `update_trip` always writes it, every
  passthrough caller — `renameTripAction` especially — must carry
  `trip.postcode` forward or a rename would wipe it; `clone_trip` carries
  the source's postcode forward like it does location.
- **The weather strip shows a specific hour, not just the day's range, for
  a single-day trip/event with a `start_time`.** `getTripWeather`
  (`src/lib/weather.ts`) calls Open-Meteo's `/v1/forecast` once per
  request — `daily=weather_code,temperature_2m_max,temperature_2m_min`
  always, plus `hourly=temperature_2m,weather_code` added to the *same*
  request only when `isSingleDay(trip) && trip.start_time` (a multi-day
  trip's `start_time` is just when packing starts, not "the weather", so
  it never triggers the extra hourly data). `pickHourlyForTime` is the
  pure nearest-hour matcher (unit-tested in `weather.test.ts`) — `timezone
  =auto` means the hourly series' local ISO timestamps line up with the
  stored `start_time` with no timezone arithmetic. A match populates
  `WeatherDay.atTime` (`{code, temp, label}`, `label` from the existing
  `formatTimeOfDay`), which `WeatherStrip.tsx` renders instead of the
  min/max range ("13°C, partly cloudy at 1pm"); no match (or no
  `start_time`, or a multi-day trip) falls back to the unchanged min/max
  line.
- **Progressive disclosure is a hard requirement.** Group vocabulary must not
  appear on solo trips; subgroup sectioning must not appear without subgroups
  (a personal list counts as a second scope and does switch sections on);
  quantity *meters* must not appear when only one is needed. Note the meter is
  the coverage bar (who's committed to how many) and is group-only — the
  *count* itself ("need 3 pillows") is a solo fact and always shows.
  **One narrow, deliberate carve-out** (decided 2026-08-01, the
  Picnic-blanket-on-a-solo-event case): `ItemSheet.tsx`'s "your own position" block gates five
  things on `showGroupInfo` (rail rung count, the initial "I'll bring it"/"I
  have a spare" split button, the stage-2/3 group-flavoured buttons, offers
  from others, "hand it to someone else"), and all five stay gated exactly as
  before — that vocabulary genuinely needs other people. But *within* that
  block, the quantity `<select>`+"Update" control and the "I can't
  anymore"/"Withdraw" unclaim link render whenever `myClaim` exists,
  independent of `showGroupInfo` — "how many am I bringing" and "undo my own
  claim" are personal facts, not coordination facts, and a solo/personal item
  had no way to express either before this. The "Your spare is on offer"
  caption sitting in the same wrapper stays `showGroupInfo`-gated (an offer
  can only be created through the gated split button, and the caption is
  about being visible to *other* packers, which doesn't exist solo). Treat
  this pairing — not the general rule — as the exception; don't widen any of
  the other four gates on the strength of this precedent.
  **The unclaim half of that pairing was narrowed again a day later**
  (decided 2026-08-02, adversarial UX audit F-05): on a
  genuinely solo *trip*, "I can't anymore" sat directly under "Not packed
  yet"/"Mark it packed" with identical link styling — two near-identical
  undo controls where "Not packed yet" alone already covers it, since
  there's nobody to coordinate with. `ItemSheet` gained a second boolean,
  `isGroupTrip` (distinct from `showGroupInfo`, which is also false on a
  personal list within a group trip — `showGroupInfo` alone can't tell the
  two apart), threaded through `ItemSheetSlot`'s constants bag from both
  page-level call sites the same way `showGroupInfo` already is. The
  unclaim link is now gated on `isGroupTrip || myClaim.kind === "offer"` —
  hidden only for a commitment on a true solo trip; "Withdraw" for an
  offer claim stays visible regardless (offers can only be created via the
  `showGroupInfo`-gated split button, so this is a vanishingly unlikely
  edge case, but a real "Withdraw" should never be hidden). The 2026-08-01
  carve-out itself — a personal list on a group trip keeps the unclaim
  link — is untouched; only the true-solo-trip case changed. The quantity
  `<select>`+"Update" control from the same pairing is also untouched.
- **Solo ≠ simple.** One person with a 110-item list needs more machinery than
  three people with twenty. Search, category filters, multi-select bulk edits,
  explicit ordering and the pooled packing-up screen are all solo-first
  features; don't gate them behind `isGroupTrip`. What group-ness gates is
  *coordination* vocabulary — claims, coverage, offers, "needs someone".
- **Group-ness counts packers, not bodies.** `trip_members.is_dependent` marks
  someone on the trip who doesn't pack their own bag (a small child), and
  `isGroupTrip` ignores them — otherwise adding a three-year-old would switch
  on claim/coverage UI he can never use. `items.for_member_id` says whose
  stuff something is, which is a different question from who's bringing it
  (`item_claims`): on a one-adult trip Priya brings everything, and the useful
  filter is "just Ivy's things". Same reasoning excludes dependents from
  `assignableMembersForList()` (`src/lib/lists.ts`) — a three-year-old is
  never a valid "hand it to" in the add-item or item-sheet assign dropdowns.
  **But a plain headcount is not one of these packers-only concerns**
  (decided 2026-08-01): "N people" (`(tabs)/layout.tsx`'s
  subline), "Cooking for N" (`meals/page.tsx`), "N coming" (the full list
  page's add-item form) and a published template's `trip_headcount`
  (`publish_list_as_template`, 0044/0093) all count every trip member,
  dependants included — only `isGroupTrip`, `InviteBox`'s "still to join",
  and the join screen's "which one are you?" have a real reason to count
  packers only (a dependent can't coordinate, can't hold an account, can't
  claim their own name). Treat any *new* headcount display that quietly
  filters `is_dependent` as the bug, not the pattern to copy.
- **Bulk delete needs the same confirm step as deleting a whole list**, since
  it's the one multi-select bulk edit that isn't reversible by ticking the
  same items again and picking a different verb. The bulk bar's Delete button
  overrides its `formAction` to `confirmBulkDeleteAction`
  (`src/app/trips/[tripId]/lists/[listId]/actions.ts`), which redirects into
  the same `ConfirmDialog` pattern used elsewhere rather than submitting
  straight through. The ticked item ids ride in that confirm screen's own URL
  (`?confirm=bulk-delete&items=id1,id2,...`) instead of a server-side store —
  nothing to expire or clean up, and the existing 500-item bulk-edit cap keeps
  the query string well within what browsers and this server accept.
- **A starter template is a template with no owner.** `owner_user_id is null`
  is what makes one platform-seeded rather than someone's own (0001 designed
  for this; 0020 finally seeded three — camping, beach, baby). No separate
  table and no flag column: the existing RLS policies already pass on a null
  owner, as does `apply_template_to_trip`'s accessibility check, so seeding
  rows was the whole feature. `visibility` is *not* the mechanism for
  ownership — that's the null owner. (It does carry weight elsewhere: since
  0044 it gates template RLS, and 0055 adds web publication on top.)
  `getTemplates()` splits the two
  groups because "did I make this?" is a fact about the data, and the new-list
  form shows them apart: a fork count means something on your own template and
  nothing on a shared one.
  **The `owner_user_id is null` rule has no test-vs-real distinction, so a
  template row created directly against the database (or via
  `save_list_as_template`/`publish_list_as_template` while testing) with no
  owner set surfaces to every user's picker as if it were a real starter,
  and — if it also picked up `visibility = 'public'` plus a `slug` — lands
  on the public sitemap (`published_to_web_at`, see 0055) with no auth at
  all.** Same shape as the ops-metrics scratch-trip hazard above: three such
  rows were found live in the shared project during
  `wpt-duplicate-template-cleanup` (two "Memorial Park picnic ... template"
  forks of the same real list, a "Packing template" with a single "Tent"
  item, a "Test provenance template" with `trip_nights: -303`). When testing the template feature directly against the shared
  database: set a real `owner_user_id`, or delete the row once the test is
  done — same rule as scratch trips.
- **A starter list has to be offered on an empty list, not just at
  `/lists/new`.** `create_trip` (0002) gives every new trip a "Packing" list,
  and the Lists tab redirects a solo trip with one list straight into it — so
  a new user never passes the Lists tab *or* the new-list form, and anything
  offered only there is invisible. The empty-list state offers the starter
  templates directly via `apply_template_to_list` (0021), which appends into
  the list you're already in rather than making another one. Worth
  remembering when adding anything else to `/lists/new`: for a first-time
  user that page is unreachable.
- **Trust copy is only ever the truth, said where the doubt occurs.**
  `/trust` ("How we treat your stuff", `src/app/trust/page.tsx`) is public —
  there's no middleware, so no auth check means reachable — and its house
  rule is that every promise on it must be checkably true in this codebase
  (no analytics scripts in `layout.tsx`, RLS-backed visibility, cascade
  deletes, real export and account deletion). Anything still aspirational
  must be labelled as such, not folded into the promise list. The
  per-screen reassurances (signup's email note, the join page's line under
  the sign-in buttons) live at the exact moment of hesitation rather than on
  a policy page three links away, because most new users arrive via a
  friend's invite link and decide right there. If a promise stops being true
  — analytics added, third-party services, email use beyond auth — the page
  and those lines must change in the same commit.
- **Account deletion won't reassign or destroy a trip out from under other
  people, so it refuses instead.** There's exactly one owner per trip and no
  ownership-transfer RPC, so `delete_own_account` (0023) has to pick a side
  when someone owns a trip others have already joined: it blocks, rather
  than auto-promoting a member who never asked to own it or deleting a trip
  that's actually happening soon out from under everyone else. The account
  page (`src/app/account/page.tsx`) checks this eagerly via
  `trips_blocking_account_deletion` and hides the delete button entirely
  when blocked, rather than showing it and failing after — the door is
  visibly shut, not trapped behind a click. A trip nobody else has joined
  (solo, or a household set up but never linked) is, for this purpose, the
  owner's own data and goes with the account, same as the trust page
  promises for a deleted trip. Deleting the actual `auth.users` row is
  deliberately *not* attempted from SQL — Auth's own sessions/identities/
  refresh-token bookkeeping needs the Admin API, called from
  `src/app/account/actions.ts` via a service-role client
  (`src/lib/supabase/admin.ts`, key never exposed to the browser). That
  action checks the key is configured *before* touching any data — deleting
  someone's trips and then failing to close the account would leave them
  with a confusing empty-but-undeletable account, which is worse than
  failing before anything happens.
- **A member can remove themselves or be removed by the trip owner — never
  by a peer.** `remove_trip_member` (0011) originally let any trip member
  remove any other non-owner member, the same trust level as adding
  someone; migration 0117 (decided 2026-08-02, adversarial UX
  audit F-10) narrowed this to self-removal (anyone) or owner-initiated
  removal of someone else, mirrored client-side by `canRemoveMember()` in
  `(tabs)/people/page.tsx` so the UI never offers a control the RPC would
  refuse. An owner may now also remove themselves when they're the trip's
  only member — there's still no ownership-transfer mechanism (see the
  account-deletion bullet above), so this only ever fires on a trip nobody
  else has joined, and deletes the trip outright (same precedent as
  `delete_own_account` for a solo-owned trip) rather than leaving a
  zero-member row nobody could ever reach again. Every FK referencing
  `trip_members(id)` already has deliberate cascade/set-null behavior from
  0001 onward (grep `references trip_members` across the migrations to see
  the full list) — the one genuinely significant side effect is
  `lists.owner_member_id` cascading, meaning removal deletes a personal
  list outright. Since a personal list is invisible trip-wide (0070), the
  owner removing someone else can't see it exists to know to warn about
  it — `member_removal_preview()` narrowly discloses just the fact and item
  count, gated by the same permission check as removal itself, so the
  confirmation dialog can name it specifically before it happens.
- **Templates carry item order.** `template_items.sort_order` (0020) exists
  because `apply_template_to_trip` used to insert with the `items.sort_order`
  default of 0, so a forked list came out in whatever order Postgres returned.
  Invisible while every template came from a list you'd just built by hand —
  fatal for a curated 26-item starter list. Naming a list is also optional
  when you start from a template: `createListAction` passes `null` so the
  RPC's `coalesce` uses the template's own name.
- **A template can be applied to a list at any time, not just when it's
  empty.** `apply_template_to_list` (0021) never actually required an empty
  list — it just appends after `max(sort_order)` — but the UI only offered
  it on the empty-list onboarding moment until 0026. Now it's also reachable
  behind an "…or add items from a template" link once a list already has
  things on it, next to the paste-a-whole-list link. Applying to a non-empty
  list risks duplicates by name ("Tent" from the template landing next to
  the "Tent" you already typed), so 0026 added a merge: a template item
  whose name matches one already on the list (case/whitespace insensitive)
  tops up that item's `quantity_needed` instead of duplicating it — nothing
  else about the existing item (category, notes, claims, status) changes.
  `apply_template_to_list` returns `(added, merged)` rather than a bare
  count so the caller can say what actually happened. Every template row is
  previewable before committing (`?template=<id>`, `TemplatePreviewSheet`)
  rather than a single-click "Add" — the empty-list moment uses this too,
  since even a first list deserves to know what it's about to become,
  especially the 26-item camping template. The preview marks which items
  will merge ("Have it") using the same name match the RPC will apply, so
  what you see is exactly what happens.
- **Gear suggestions are relevant to the trip, not just "have you brought
  this before."** `suggest_gear_for_trip()` (0070, filtered in 0087) used to
  suggest any `person_gear` row the member had ever packed, on any trip —
  so a picnic could get offered a 2-person tent. 0087 added a filter: a
  suggestion's category must already appear on one of the trip's own lists
  (scoped through `list_owner_visible`, same as the function's existing
  already-on-this-trip exclusion check). Empty-trip edge case, a deliberate
  choice, not an accident: a trip with no categorized items yet has no
  vocabulary to filter against, so it falls back to the old unfiltered
  behavior in that one case — the widget doubles as an onboarding nudge
  before anyone's added anything, and suggesting nothing at that exact
  moment would be a worse first impression than an occasionally-irrelevant
  suggestion. Filtering switches on the moment the trip has one categorized
  item.

## Legal pages

`/privacy` and `/terms` are the formal counterparts to `/trust`, same house
rule: every statement checkably true in this codebase, plain words, honestly
labelled as not-yet-lawyer-reviewed. The same-commit rule extends to them —
if a promise changes, `/trust`, `/privacy` and the front-door lines change
together. `robots.ts` disallows `/trips/`, `/join/` (capability URLs must
never be indexed), `/account` and `/auth/`; `sitemap.ts` lists the five
public pages (`/`, `/how-it-works`, `/trust`, `/privacy`, `/terms`).
