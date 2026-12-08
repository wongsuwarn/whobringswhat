# App architecture

> **Covers:** server-first rendering and the no-JS invariant in detail, routing of trip tabs, the invite widget, the trip store and item sheet, client-side grouping/search, shared data access, failure states and form-error conventions.
> **Read when:** before adding a page, route, client component, server action or error path, or changing the item sheet / grouping toggle.

## Architecture

- **Server-first, almost no client state.** Interactions are
  `<form action={serverAction}>` plus a redirect. Panels and sheets are
  URL-driven (e.g. `?item=<id>`), which keeps them linkable, refresh-safe, and
  working without JavaScript. The client islands are deliberate and few:
  `TripNav` (pathname highlighting), `InviteLink` (copy-link field + button),
  `OfflineProvider` + `OfflineTickForm` (see Offline in `live-sync-and-optimistic-writes.md`), and `TripTitle`
  (inline rename on the tab-header title — a client toggle because that title
  lives in a layout, and layouts don't get `searchParams`, so the solo list
  screen's URL-driven `?rename=1` can't be read there; its pencil is a real
  link to `/edit` so it still renames without JS).
- **The app keeps working with JavaScript disabled — this is a permanent
  architectural invariant, not an informal preference** (decided
  2026-07-30, ahead of the live-sync rollout). Client-side enhancement on top of markup
  that still works without it — an optimistic paint, a `pushState` instead of
  a navigation, a reactive store hydrated from server-rendered props — is
  fine and is exactly what that rollout adds. The invariant is broken only if
  a control ends up rendered *solely* by client-side state with no
  server-rendered/no-JS equivalent, or a server action is deleted because
  "the client does it now." Watch for this specifically in review: it's
  invisible in a diff that only adds code, and only shows up once the
  server-rendered fallback is quietly removed. A *deletion* elsewhere can do
  it too: the dashboard's single "+ New" button (2026-08-05, consolidating the
  old New trip/New event pair) removed the only no-JS route to `?kind=event`,
  so `NewGatheringForm`'s two kind tabs are now real `<a href="/trips/new
  ?kind=…">`s with their click intercepted — keep the hrefs, they are that
  form's whole no-JS door.
- **Trip tabs are routes, not state.** `/trips/[id]` (Lists), `/mine`,
  `/meals`, `/people` live under `src/app/trips/[tripId]/(tabs)/` with a
  shared layout owning the trip header and tab bar. List detail
  (`lists/[listId]`) sits outside the group on purpose — it's a drill-in with
  its own back row. A solo trip renders no tab bar at all, and a solo trip
  with one list redirects straight to that list.
- **The invite widget (link, sayable code, owner-only Reset) is trip-level
  header chrome, not tab content.** `InviteBox` (`src/components/InviteBox.tsx`)
  renders once from `(tabs)/layout.tsx`'s `<header>`, above `<TripNav>`, so it
  shows identically on every tab instead of two drifting copies (it used to be
  duplicated inside Lists and People, with People's richer loud/quiet-row
  split and Reset links missing from Lists — that inconsistency was the
  original bug report). Gated on `currentMember` existing only — deliberately
  **not** `isGroupTrip` or trip phase: a solo trip's People tab is a
  deliberate "invite someone" drill-in, and Reset must stay reachable on a
  finished trip (a leaked link/code is still leaked after the trip). The loud
  "Invite the others" card (vs. the quiet link+code+Reset row) is the one
  part gated on not-ended, passed as `InviteBox`'s own `ended` prop. Its Reset
  links always deep-link to `/people?confirm=reset-link` /
  `?confirm=reset-code` regardless of which tab you're on: layouts don't get
  `searchParams` in this app (see `TripTitle`'s note above), so the
  confirm-dialog rendering that reacts to that query param has to stay on a
  page that does — People already owned it.
  **On a group trip, that header widget also stages down as the group
  actually joins** (`inviteBoxStage` in `InviteBox.tsx`) — the loud "Invite
  the others" card only while nobody but the creator has joined; once at
  least one other packer has, a one-line "N of M still to join · Copy
  invite" row; and once more than half the packers have joined, the widget
  leaves the shared header entirely (`InviteBox` returns `null`) and
  `InviteBoxDetails` — the same link+code+Reset row, extracted so both
  call sites share one implementation — renders instead as its own section
  on the People tab, matching where Reset lived before the header
  consolidation. The trigger is real joins only, never "link copied" or
  anything else transient. Solo trips and ended trips below the fold
  threshold keep the plain detail row unchanged (`inviteBoxStage` returns
  `"detail"` for `!isGroupTrip`, and for an ended trip that hasn't crossed
  the fold threshold) — an ended trip only skips the loud pitch, since
  Reset must stay reachable on a finished trip regardless of stage.
- **The trip store (live-sync Phase 1: read-only hydration; Phase 2: optimistic Tier-1 writes).** `src/lib/store/trip-store.ts`
  defines `TripClientState` — `lists` (with nested `items`/`item_claims`) and
  `threads` (already-folded `trip_messages`/`trip_thread_reads`) — the
  coordination-state boundary decided in the live-sync design. `toClientState()`
  projects it off `getTripBundle`'s result (which can't cross to a client
  component as-is: it holds the `supabase` client and the full auth `user`).
  `TripStoreProvider` (`src/components/TripStoreProvider.tsx`) hydrates it
  into context with zero extra fetch. It's mounted in
  `src/app/trips/[tripId]/layout.tsx` — **not** `(tabs)/layout.tsx` — because `lists/[listId]` sits outside
  the `(tabs)` group (previous bullet) and is the primary consumer; mounting
  one level up reaches both without touching that routing split, and costs
  nothing extra since `getTripBundle` is `cache()`-wrapped. This is why
  Mine/Meals/People/Asks are already in the store's scope with no changes
  of their own — nothing pulls from it yet, but Phase 3 (live sync) can
  without another layout change.
  The item sidebar (`?item=<id>`) opens from this store via `pushState`
  instead of a server round trip: `SheetLink` (wraps the row's
  `<Link prefetch={false}>`, unchanged markup) and `SheetProvider` +
  `ItemSheetSlot` (both in `lists/[listId]/page.tsx` only — page-scoped, not
  trip-scoped, because *which* item is open is a fact about that page's URL,
  and only a page — not a layout — gets `searchParams` to seed it correctly).
  `ItemSheet` itself needed no changes: it's a plain function component with
  no hooks, so it renders fine from either the server (direct load, refresh,
  no-JS) or `ItemSheetSlot`'s client tree. Props that don't depend on which
  item is open (`assignableMembers`, `usedCategories`, `canWrite`, etc.) are
  passed through as a `constants` bag computed once by the page rather than
  re-derived client-side — re-deriving `usedCategories` in particular would
  duplicate `getTripCategories`'s category-casing ranking, which must track
  migration 0047's `resolve_category_casing`. `ItemSheetSlot` also fires the
  `mark_thread_read` RPC client-side (via the browser Supabase client, the
  same sanctioned pattern as the offline queue) on the open transition,
  since Phase 0's fire-and-forget server-render call never runs for a
  `pushState` open. **`SheetProvider`'s `openItemId` only reacts to
  `popstate`** (Back/Forward), not to an ordinary `<Link>` navigation — a
  plain `next/link` `Link` to the closeHref moves the address bar via its
  own `history.pushState` under the hood but never fires `popstate`, so the
  sheet was stuck open after "Done"/backdrop clicks once this pushState
  open path shipped (found and fixed as a live bug on the picnic sample).
  Every close affordance (backdrop, "Done", `Escape`) must go through
  `SheetCloseLink`/`sheet.closeItem`, the same pushState-and-set-state path
  `openItem` uses — never a bare `<Link href={closeHref}>`.
  **Keyboard focus management lives in `ItemSheetSlot.tsx`, not
  `ItemSheet.tsx`** — the sheet component stays hookless on purpose (see
  above), so a single `useEffect` keyed on `openItemId` in the slot moves
  focus into the sheet on open (`id="item-sheet"`/`tabIndex={-1}` are
  static props on `ItemSheet`'s root, added for exactly this), traps
  Tab/Shift+Tab inside it, and restores focus to the triggering row via the
  effect's own cleanup. Only degrades correctly for the no-JS path because
  it's pure client-side enhancement — the SSR'd dialog markup (`role`,
  `aria-modal`, `tabIndex`) is unaffected either way. **The focusable-
  elements selector must exclude `input[type="hidden"]`**: every
  `EnhancedForm` on the sheet carries several hidden fields (item id,
  mutation id, …), and a plain `input:not([disabled])` selector matches
  them — since a browser silently refuses to actually focus a hidden
  input, whichever one happens to be first in DOM order made the initial
  `.focus()` call a silent no-op (confirmed live: `document.activeElement`
  never left the triggering row). `offsetParent !== null` is the general
  visibility filter layered on top.
- **The Category/Person grouping toggle is client-side, same pushState
  shape as the item sheet.** `GroupViewProvider`
  (`src/components/GroupViewProvider.tsx`) holds the live `group` and, like
  `SheetProvider`, needs its own `popstate` listener since `pushState`
  moves the address bar without the Next router. The full list page
  (`lists/[listId]/page.tsx`) computes **both** `categorySections` and
  `personSections` on every render — regrouping items already loaded costs
  nothing — and `GroupToggle`/`GroupControls`/`GroupSections` (all client)
  pick between them instantly instead of the RSC round trip a plain
  `<Link>` toggle used to cost (~700ms server-side per toggle, confirmed
  before this shipped). `GroupControls` also owns the filter/category/who
  chips and the search+select row, because their hrefs must thread the
  *live* client-side group or narrowing by filter right after toggling to
  Person would silently drop back to Category — the search form's own
  hidden fields don't carry `group` (pre-existing, unrelated gap, left as
  is). `ItemSheetSlot` takes `sheetBase` **without** `group` and appends
  the live group itself, so closing the sheet after a client-side toggle
  lands back on the right view rather than the view from the last real
  render. The inline sole-list view (`SoleListSection`,
  `src/components/SoleListSection.tsx`) follows the same shape and, since
  the trip-page inline-filters rollout below, mounts the *same*
  `GroupToggle`/`GroupControls`/`GroupSections`/`ConfirmDialog` components
  as the full list page rather than a parallel hand-rolled version.
- **The list search box filters live, per keystroke, with no navigation.**
  `GroupViewProvider` also holds `liveQuery`/`setLiveQuery` (`null` means
  "no live typing yet, fall back to the server-rendered `query`" — distinct
  from `""`, an explicit clear) alongside `group`, same shared-context shape.
  `GroupControls`' search `<input>` is controlled off `liveQuery ?? query`
  and resets `liveQuery` to `null` in a `useEffect` keyed on `query` (a
  fresh `query` prop means a real navigation just landed). `GroupSections`
  filters its already-rendered `sections` against `itemMatchesQuery`
  (`src/lib/list-view.ts`, extracted out of `computeListViewState` so the
  client filter can't drift from the server one) rather than re-running the
  grouping pipeline or navigating on every keystroke. The plain
  `<form method="get">` GET submission (Enter, the search icon) is
  untouched and still the no-JS baseline — only the input's displayed value
  and onChange are new.
- **A category/person section caption in `GroupSections.tsx` is bigger,
  higher-contrast, and sticky** (Simon's feedback, 2026-08-02, from the real
  Memorial Park picnic event: easy to miss mid-scroll). Bumped from
  `text-faint` at 11px to `text-ink` at 13px/semibold — the caption stays a
  plain caption over a hairline, never the filled band an earlier redesign
  deliberately removed (see `visual-system.md` before reintroducing
  one). `position: sticky` pins whichever section you're scrolled through
  near the top; `bg-surface` keeps scrolled-past rows from showing through,
  and the existing hairline below the caption doubles as the separator when
  stuck. The inter-section rule moved from the `<h2>` to its wrapping `<div>`
  (`border-t` on every section but the first) so the sticky caption itself
  carries no top border to fight with the handoff — verified live that one
  section's sticky header cleanly hands off to the next with no overlap or
  double-line glitch, on both the full list page and the trip page's inline
  `SoleListSection`, at both desktop and mobile widths, in both grouping
  modes. Since `GroupSections` is the one shared component behind all of
  those call sites, nothing else needed to change.
- `getTripBundle` (`src/lib/data/bundle.ts`) is the per-request cached fetch
  the layout and tab pages share — that's what makes the Mine tab badge
  affordable. Other data access lives in `src/lib/data/trips.ts`; types mirror
  the SQL schema in `src/types/models.ts`.
- Server actions take an explicit `return_to` where the same control appears on
  more than one page.

## `AvatarCluster` inside links

**`AvatarCluster` (`src/components/Avatar.tsx`) is the app's first
tooltip/popover-shaped primitive** — hover-or-tap reveals every member's
name, via `<details>`/`<summary>` so the reveal needs zero JS (a no-JS
click still toggles it; hovering on a pointer-capable device is a small
client `mouseenter`/`mouseleave` enhancement on top of the same native
`open` attribute). All three call sites (dashboard `TripCard`, the trip
header, `ItemRow`'s multi-committer chip) sit inside a `next/link` `<a>`.
Confirmed live (`wpt-avatar-cluster-hover-names`) that this is safe for
the *browser's own* navigation — a click landing on a nested `<summary>`
only ever runs the nearest interactive ancestor's default action, never
also the outer `<a>`'s — but `next/link`'s `Link` still needs an explicit
`stopPropagation()` on the `<details>` click, since `Link` attaches its
own React `onClick` that intercepts any bubbled click inside the anchor
for client-side routing, unconditionally, regardless of what inner
element already consumed it. Worth knowing before adding any other
interactive control nested inside a `Link`/`SheetLink` row.

## Failure states and pending feedback

- `src/app/error.tsx`, `global-error.tsx` and `not-found.tsx` are the branded
  boundaries — a thrown RPC error or bad link must never show Next's raw
  screen. **Never call `notFound()` from a layout**: thrown from
  `(tabs)/layout.tsx` it renders a blank page in dev (the layout returns bare
  `children` when the trip is missing and every tab page raises its own
  `notFound()`). `getTripBundle` short-circuits non-UUID trip ids to
  `trip: null` so garbage ids 404 instead of surfacing a PostgREST cast
  error, and redirects signed-out visitors to `/login?next=…` so deep links
  resume after login.
- Mutating server actions wrap their RPC calls in `tryAction`
  (`src/lib/action-errors.ts`), which redirects back to the acting page with
  `?error=` instead of falling through to the error boundary. New actions
  should do the same; validation errors keep their explicit redirects.
- **A redirect-on-error must echo back what the user typed/selected, not
  just the error message** — `redirect()` throws away the POST body, so a
  bare `?error=` redirect silently discards the whole form (fixed in four
  places at once: `updateMealAction`'s day field, paste-a-list, the new-list
  form, add-item). Echo via short, distinct-prefixed query params
  (`add_name`, `add_category`, … on the list page specifically, since it
  already owns `?category=`/`?q=` for filtering — a bare `?category=` would
  collide) read back into each field's `defaultValue`/`defaultChecked`.
  **A short-lived, path-scoped cookie, not a query param, for content that
  can run long** (paste-a-list): confirmed live that browsers cap a single
  cookie around ~4096 bytes and silently drop anything over that — a ~15KB
  encoded paste's `Set-Cookie` header was present in the raw HTTP response
  but never reached the browser at all. `stashPastedForRetry` in
  `lists/[listId]/actions.ts` caps the stash to a safe byte budget, trimmed
  at a line boundary, with an honest note when it had to truncate — full
  round-tripping of an arbitrarily large paste isn't achievable without
  server-side ephemeral storage this app doesn't have.
- Submit buttons are `SubmitButton` (`src/components/SubmitButton.tsx`) —
  disables and dims while its form is pending, degrades to a plain button
  without JS. Use it for any new `<form action=…>` submit control.
- **A no-JS radio+`peer-checked/…` toggle (`TripWhenFields`,
  `DishContributionFields`) must not put `required` on a field inside a
  hidden panel.** `display: none` doesn't reliably bar an element from
  constraint validation across engines, so the *inactive* panel's required
  field can silently block submitting the active one — confirmed live,
  looked like the submit button doing nothing. Validate emptiness
  server-side instead (matches how `addMealAction` already checks `name`).
