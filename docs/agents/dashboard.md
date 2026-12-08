# Dashboard (Trips & events index)

> **Covers:** the phase-aware `TripCard`, the "Next up" focal gathering, ordering, layout grids, the focal sentence, and the server-proxied destination map.
> **Read when:** before touching `src/app/page.tsx`, `src/lib/dashboard.ts`, `src/lib/focal.ts` or the `/map/[postcode]` route.

- **The dashboard's `TripCard` third row is phase-aware, not one fixed
  signal** (decided 2026-07-31, from a dashboard importance review; unread-asks/
  messages nudging was explicitly deferred). `src/app/page.tsx`'s `TripCard` swaps what the third row says
  by `tripPhase`: upcoming-far stays coverage/gaps as before;
  upcoming-within-`NEAR_DEPARTURE_DAYS` (7) adds practical residue
  (to-buy/to-charge/pack-last, from `residueStats()` in `src/lib/items.ts`);
  `current` swaps the amber gap chip for the pack-last pile count, since
  "who's covered" stops being the live question on departure morning;
  `past` shows "N things still to hand back" (`unreturnedGearCount()`,
  mirroring the trip page's own wrap-up crossings+borrowed-items logic)
  only when nonzero, replacing the old static "Save any list as a
  template" line that repeated on every past card forever. Also new:
  `yoursStillToPack()` powers a quiet "N of yours still to pack" on group
  trips — the dashboard's first personal-obligation signal, deliberately
  descriptive not prescriptive — and a happening-now card gets a small
  `border-ok` accent instead of reading identically to a trip three weeks
  out. All of this reads off data `getTripLists` already fetches; no new
  queries.
- **The Trips & events index leads with one gathering ("Next up") and
  returns the rest as a lighter ruled list ("After that")** — the
  approved taste calibration (Next Up · Room to Arrive · Quiet
  Coordination · Ruled Field). Load-bearing points before touching `src/app/page.tsx`:
  - **"Next up" is `mainActive[0]`, not a ranking.** Ordering moved into
    `src/lib/dashboard.ts` (`sortActiveGatherings`/`sortPastGatherings`/
    `splitNextUp`, unit-tested) with its rule *unchanged* — by start date,
    undated last (`?? "9999"`), samples after real ones via a stable second
    sort. A happening-now gathering leads because it started earlier, not
    because anything special-cases it. Don't add a score, a recency weight
    or a phase precedence; the tests pin exactly this.
  - **`FocalGathering` and `TripCard` are two weights of one row.** They
    share `GatheringSummary` and `gatheringFacts()` so the focal can't
    quietly say something the lighter row doesn't (or drop a fact it still
    shows — the `gaps === total` "nothing claimed yet" branch and the
    near-departure `residueParts` line are the two easiest to lose).
    Subordination is scale and air, never fewer coordination facts.
  - **The gathering's name is the only Newsreader display step in the row.**
    The date numeral and coverage fraction are working state, so both stay in
    Hanken at ordinary weight, just larger. This is the approved narrow-serif
    boundary: named gatherings get Newsreader; framework and facts do not.
  - **Weather Slate changes the foundation, not this composition.** Ground is
    warm graph-paper `bg-canvas`, working material `bg-surface`, separators
    `hairline`/`hairline-strong`, and the historical `pine` utility names now
    resolve to slate identity/action. Green/rust retain state meaning.
    `--color-canvas-deep: #ECEEEA` remains the separately-approved Field echo,
    not the page ground.
  - **The page canvas widens at `lg` only** (`lg:max-w-6xl` on `<main>` plus
    `AppHeader width="desktop-wide"`, which must move together or the header
    row stops aligning with the content). The empty-account branch keeps its
    own `max-w-2xl` reading measure. `/account` is on the same frame
    (2026-08-06 — it was stuck at `max-w-2xl` and read inset beside this page
    and `/how-it-works`); its sections take the widened frame while prose
    keeps `max-w-2xl` and the stat tiles `max-w-3xl`, since a wider frame is
    what that page was missing, not wider sentences.
  - **Both row grids use fixed tracks, never `auto`.** Each row is its own
    grid, so an `auto` track sizes to *that* row's content and one row's
    progress block starts at a different x from the next one's — measured
    live at 1280 before it was fixed. The `lg` inset (`lg:pl-7`/`lg:pr-7`,
    and 2px less on the happening-now left rule) matches the focal field's
    own padding so the focal and every later row share one left and one
    right vertical.
  - **A `shrink-0` child inside a `truncate` flex line gets clipped, not
    wrapped.** That's what cut the Sample badge to "SAMPL" at 390px
    (measured: 24px of the badge past the line's own overflow edge, and
    overlapping the avatar cluster). Both titles are now ordinary inline
    flow — `KindMark`/`SampleBadge` are inline, the name wraps — and the
    avatars moved out of the title line into the row's people column.
  - **The focal is a "living" hero, and it is deliberately not one big
    `<Link>` any more** (approved redesign, 2026-08-06). It now
    carries a countdown chip (re-presenting `leaveLabel`, never a ticking
    client clock), a who's-coming names line beside `AvatarCluster`, a
    two-tone coverage pulse, one concrete sentence, and an explicit "Open
    the {noun}" action — so it holds several real links, and an anchor
    can't nest inside an anchor (the same constraint `ItemRow`'s tick
    control already lives under). `TripCard` is untouched and stays
    whole-row clickable. Everything shown is phase-shaped by the facts that
    were already computed (`tripPhase`, `residueStats`, `yoursStillToPack`,
    `NEAR_DEPARTURE_DAYS`); no new ranking, and `dashboard.ts`'s ordering is
    unchanged.
  - **`src/lib/focal.ts` owns the sentence, and it must stay descriptive.**
    `focalNarrative()` says which thing somebody's actually got and which
    is still open ("Nadia's got the tent; the camping stove's still open"),
    swapping to the grab-on-the-way-out pile once the trip is `current`.
    Three rules it encodes and that a rewrite must keep: it never names the
    viewer's own commitment (that's the separate "N of yours still to pack"
    line — one nudge is descriptive, two nag), it never compares packers,
    and it returns `null` exactly when `GapSignal` would say "nothing
    claimed yet", so the field never states the same thing twice. Names
    come from `prosaicNames()` — a plain first name, promoted to
    `shortDisplayName`'s "Nadia O." only when two members' first names
    actually collide, because a sentence isn't a column of chips. Unit
    tested; derive from the same `progressItems` set the coverage uses, so
    a personal list can never leak into it.
  - **`ProgressBar`'s `gaps` prop is opt-in and only the focal passes it.**
    Covered and open always account for the whole plan, so the two-tone bar
    is a composition, not a progress bar — and it uses `bg-amber-line`, the
    border-weight amber, since a large open share is an ordinary early-days
    trip rather than an alarm. Passed as 0 when `gaps === total`, so a plan
    nobody has started stays an empty track. Every other caller omits it and
    renders exactly the single-fill bar it always did.
  - **The destination map is server-proxied OpenStreetMap, and that is a
    privacy decision, not an implementation detail.** `/map/[postcode]`
    (`src/app/map/[postcode]/route.ts`) geocodes through the same
    `geocodePostcode` the forecast uses, fetches the two-to-four tiles the
    window overlaps **server-side**, and returns one SVG with the tiles
    inlined as data URIs, the marker drawn, and the required attribution
    inside the picture. The browser therefore makes one same-origin request
    and never contacts a tile server — which is what lets /trust and
    /privacy keep enumerating exactly who is involved (they gained
    OpenStreetMap as a fourth service in the same commit, per the
    same-commit rule in `AGENTS.md`). Never swap this for a Google/Mapbox/Leaflet embed or
    a bare `tile.openstreetmap.org` `<img>`: all three put the viewer in
    front of a third party. Written against the OSM tile usage policy —
    contactable `User-Agent`, seven-day TTL, attribution, and a signed-in
    gate so an open endpoint over ~1.8m UK postcodes can't turn us into the
    bulk downloader the policy forbids. `src/lib/static-map.ts` holds the
    (unit-tested) Mercator maths; its window size is also a payload budget,
    since a dense city tile is several times a rural one.
  - **Neither durable QA fixture has a postcode, and samples never lead the
    page — so the focal's weather and map cannot be photographed from the
    standing fixtures.** Build a temporary real trip with a postcode through
    the app's own RPCs, capture, and delete it; see
    `.pr-assets/wpt-living-homepage/README.md` for the method and the three
    phase captures it produced.
