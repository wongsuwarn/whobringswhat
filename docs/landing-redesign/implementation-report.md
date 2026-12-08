# Implementation report — landing page rebuild

Phase 6–10. Companion documents: `product-truth.md` (what the product
actually is), `audit.md` (why the old page was replaced), `references.md`
(what was borrowed and from where), `concepts.md` (three directions, scored,
one chosen). Before/after screenshots: `docs/pr-assets/landing-redesign/`.

---

## 1. The chosen concept

**The Kit List.** The page is built as the object these groups already keep —
a kit list, printed. Warm paper ground, hairline **rules instead of cards**,
numbered entries down a left spine, a punched luggage tag at the top, marker
notes in the margin, and one full-bleed dark band for pacing.

It was chosen over *Answered* (the group-chat question resolving) and
*Departure Morning* (the trip as a timeline) because it scored highest on the
brief's own criteria — 53/55 against 36 and 44 — and, more importantly,
because it is the only one of the three that is simultaneously the most
comprehensible **and** the most distinctive, and the only one whose mobile
execution is stronger than its desktop execution rather than a stacked
afterthought. A list is a natively vertical object.

Two grafts were taken deliberately: the **antithesis headline** from
*Answered* (recognition beats description in the first two seconds) and the
**lifecycle section order** from *Departure Morning* (the product genuinely
has one). Both rejections are recorded with reasons in `concepts.md`; the
short version is that *Answered*'s no-JS fallback is a different and weaker
page rather than a degraded one, which disqualifies it in a codebase where
JS-off is a permanent architectural invariant.

---

## 2. The product story the page now tells

Eight beats, in trip order, each carrying one idea:

| | | |
| --- | --- | --- |
| Hero | *Everyone's bringing something. Nobody's quite sure what.* | Recognition, then the answer — with the product's notation set **inline in the lead sentence**, so the reader learns the entire visual language while reading the pitch. |
| 01 | *It's nine o'clock the night before.* | The chat, and the same questions already answered. The loudest block on the page, on the only dark ground. |
| 02 | *Three things, and then it runs itself.* | The calm walkthrough. Start a list · share one link · watch it cover itself. |
| 03 | *Everyone can see who's bringing what. Only you can see you've packed it.* | Packed-status masking, demonstrated as **the same row drawn twice, from two people's accounts**. Plus the asks board — the altruism surface. |
| 04 | *Exactly as complicated as the trip is.* | Solo vs four households, side by side. Household lists, personal lists, and the event framing. |
| 05 | *Half of it can't be packed until you're walking out of the door.* | Grab-on-the-way-out, charge state, offline ticks. |
| 06 | *Next year starts with what you learnt this year.* | Next-time notes, gear home (including borrowed-from-outside), clone, vague dates. |
| 07 | *What it doesn't do.* | Six plain facts, the densest and least decorated block on the page. |

Nine capabilities appear that the old page never mentioned: the asks board,
personal lists with real read-privacy, packed-status masking, the
Needed→Committed→Packed rail's vocabulary, offline ticks, wrap-up and gear
returns, borrowed-from-outside, vague dates, and the spoken invite code
promoted from a footnote.

---

## 3. Major copy decisions

**The old page's copy was the thing worth keeping, and its concreteness is
inherited wholesale.** "Who's got the speaker", "do we have 3 sleeping bags
or 2??", "the ice packs still in the freezer", "two lighters isn't enough",
"plan it together on the sofa, or let one of you quietly sort the lot" — all
survive, several verbatim.

What changed:

- **The headline is a recognition pair, not a feature statement.** The old
  "Know who's bringing what — and what's still missing" is a good sentence
  that describes the product; "Everyone's bringing something. / Nobody's
  quite sure what." makes the reader recognise their own group first. The
  eyebrow ("Shared packing lists for trips & events") does the "what is this"
  job, so the five-second test still passes — Apple's eyebrow/statement
  hierarchy, applied.
- **The lead sentence contains the product.** *"Nadia's got the tent ●, three
  sleeping bags are needed and two are spoken for ▰▰▱, and the mallet is
  still nobody's ○"* — the real dot, the real meter, the real ring, inline.
  Borrowed from mymind's tag-pills-in-a-sentence device, and it is the single
  most product-specific thing on the page: it cannot be transplanted, because
  the notation is the product.
- **Trust is stated as facts, not values.** Entry 07 is a ruled list of six
  plain sentences, each checkable against the code, in the same register
  `/trust` uses. No "we believe" anything.
- **"Nobody had to be chased"** replaces the old "no chasing" — descriptive,
  not prescriptive, per the house rule.
- **Typographic apostrophes** throughout the marketing pages (`’`, not `'`).
  A display serif at 72px makes a straight quote look like a mistake.

Copy rules **not** touched, because they are promises the database keeps:
someone else's settled item is "covered" and never a tick; an offer never
closes a gap; household lists are "visible to everyone, editable only by
them"; gear is "yours"; no testimonials, user counts or template fork counts.
Both `Landing.tsx` and `landing-mocks.tsx` carry these in their header
comments, with the reason each exists.

**One accuracy correction the rebuild found:** the old page drew a
"Needs someone" pill on gap rows. `ItemRow.tsx` retired that pill when the
amber status dot took the job over — the words now survive only as a filter
chip label in `GroupControls.tsx`. The new mocks use the amber ring, and
"N more needed" once part of a quantity is covered, which is what the app
actually renders. The old coverage meter's uncovered segments were also
drawn as `bg-pine/20`; the real `QuantityMeter` uses `bg-amber-soft` with an
amber outline.

---

## 4. Major visual decisions

### The design system

| | Rule |
| --- | --- |
| **Display type** | Fraunces, variable, **display optical cut (opsz 144), SOFT 0 / WONK 1**, weights 400–700, latin subset. Self-hosted, 32 KB. The WONK axis (single-storey *g*, swashed descenders) is the point, not a default — it is what makes the face read as cut by a person rather than specified from a menu. |
| **Label type** | The existing `.stencil` mono caps, inherited from the old page — the one type idea there with genuine character. |
| **Body type** | The system stack, at **16px** (up from 13.5px). |
| **Type scale** | **Six fluid steps** — display / statement / entry / lead / read / aside — replacing ten sizes with no ratio between them. |
| **Spacing** | Keyed to the list: hairline between rows, rule + large air between entries. Air varies **deliberately** — hero and closing breathe, entry 07 is dense. |
| **Colour** | Marketing-scoped paper ground (`#f2efe6`) and one dark band (`#1d2a24`), in **new token names only**. Product semantics (pine/ok/amber/dashed) are never redefined and appear only where they carry product meaning. |
| **Border & radius** | **Rules, not cards.** Radius only on a device screen, an avatar, a pill CTA. |
| **Surface & texture** | Paper + rules + one punched hole. No noise images, no gradients, one shadow (the hero screen). |
| **Product-UI framing** | Real notation at **1:1 scale**, sitting directly on the paper between rules. |
| **Icons** | The app's own idiom, plus the hand-drawn marker arrow promoted to an every-width annotation system. |
| **Motion** | Filling-in only. CSS scroll-driven, no JS. |
| **Responsive** | One vertical object at every width; desktop adds a spine column, it does not change the layout's identity. |

### The choices worth defending

- **Rules, not cards** is the single highest-leverage decision. The old page's
  eight `rounded-2xl border bg-surface` blocks on a near-white ground were the
  whole reason it read as a dashboard; hairline-divided fields on paper read
  as printed matter. It is also one line in the system, so it is easy to keep
  and easy to break — hence the warning in `Landing.tsx`'s header.
- **A display serif** removes the product from the software category before a
  word is read, and it is the direct opposite of the brief's "interchangeable
  geometric sans-serif" anti-pattern — which is exactly what the previous
  Futura/Jost setting was.
- **The dark band appears once.** Pacing comes from one contrast event, not
  from making every section look different.
- **The hero headline spans the full measure** rather than sitting beside the
  mockup. An antithesis pair only lands if each half is one line; in a
  half-width column it wrapped into five, which was measured and fixed.
- **The product screen is 1:1.** The old phone chassis shrank the app's most
  recognisable object — a row — below legibility, and vanished below `lg:`
  where most visitors are. The URL line survives from the old design because
  its reasoning was sound: a bare device silhouette implies an app to
  download, and there isn't one.
- **The margin notes now render at every width.** On the old page they were
  `lg:`-only, so the page's only hand-authored flourishes never reached a
  phone.

---

## 5. Files and components changed

**Rewritten**
- `src/components/Landing.tsx` — the page.
- `src/components/landing-mocks.tsx` — the marketing system's building blocks
  (`Entry`, `Rule`, `Screen`, `KitRow`, `Meter`, `Step`, `Panel`, `Marginal`,
  the chips, the inline-notation atoms, `MarketingFontPreload`, `CAST`).
- `src/app/how-it-works/page.tsx` — moved onto the same system.

**Extended (defaults unchanged, so no app screen moves)**
- `src/app/globals.css` — marketing token layer, `@font-face` pair, motion
  layer, `.kit-page`/`.kit-band` focus scope. Dead `.hero-cell-2`,
  `.hero-cell-3` and `.caret-blink` rules removed with the hero they belonged
  to.
- `src/components/PageFooter.tsx` — `tone` prop (`"app"` default).
- `src/components/AppHeader.tsx` — `width` prop (`"app"` default). Exists for
  one caller: `/how-it-works` renders this header over `max-w-6xl` content,
  and at the app's own `max-w-2xl` the header sat ~240px inset from
  everything beneath it.
- `src/components/Logo.tsx` — `whitespace-nowrap` on the wordmark. A wordmark
  that wraps stops being a wordmark; the landing tag at 360px found it.
  Verified no overflow at 320px on `/login`, `/signup`, `/join`, `/trust`.
- `src/lib/offline-queue.ts` — supabase import made dynamic (see §7).

**Added**
- `public/fonts/fraunces-display-latin.woff2` (32 KB) and
  `public/fonts/Fraunces-OFL.txt` (SIL OFL 1.1, required to accompany the
  font).
- `docs/landing-redesign/*.md`, `docs/pr-assets/landing-redesign/*.png`.

**Not touched, deliberately:** the mark in all five synced files
(`public/icon.svg`, `Logo.tsx`'s geometry, `apple-icon.tsx`, both
`opengraph-image.tsx`), every authenticated surface, every RPC, every
migration.

---

## 6. Dependencies

**None added. None removed.** `package.json` is byte-identical.

The display face is a self-hosted static asset, not a package: 32 KB of
woff2 in `public/fonts/` with a plain `@font-face`. `next/font/google` was
considered and rejected because it cannot pin a variable axis to a single
value — it would have shipped Fraunces at its *text* optical cut (opsz 14),
which is the wrong drawing at 72px, and 36.5 KB instead of 32 KB. Self-hosting
also removes a request to a font CDN, which matters for a page that promises
"no tracking".

Everything else is CSS: scroll-driven animation via `animation-timeline:
view()`, no IntersectionObserver, no animation library, no client component
of the page's own.

---

## 7. Performance

Measured against `next build` + `next start`, not intuition.

| | Before | After |
| --- | --- | --- |
| JS on `/` (compressed) | **259.1 KB** (13 chunks) | **196.1 KB** (12 chunks) |
| CSS | 9.6 KB | 10.2 KB |
| Font | — | 32.5 KB |
| HTML (gzip) | 12.9 KB | 16.5 KB |
| **Total** | **281.6 KB** | **255.3 KB** |
| CLS | 0 | **0** |
| LCP | not captured | **68 ms**, element = the `<h1>` |

**The 63 KB JS saving is a real bug fix, not accounting.** `OfflineProvider`
is mounted in the root layout and imports `src/lib/offline-queue.ts`, which
had a top-level `import { createClient } from "@/lib/supabase/client"`. That
pulled the entire supabase-js browser client — auth, realtime *and*
postgrest, 241 KB raw — onto every page including a signed-out marketing page
with no client components at all (confirmed by grepping the served chunk for
`GoTrue`/`postgrest`/`realtime`, before and after). The import is now dynamic
inside `replayQueue`; `readQueue`/`pushOp` are pure `localStorage` and need
nothing. Re-verified after the change: no landing chunk contains supabase.

**CLS is 0 with the font swapping in**, because the fallback `@font-face`
carries *measured* metrics — at 600/100px the headline string sets 1237px in
Fraunces against 1630px in Georgia, so `size-adjust: 76%`, with
`ascent-override`/`descent-override` of Fraunces' own 0.98/0.26 em divided by
that same factor. Also verified under Slow 4G + 4× CPU throttling at 390px:
FCP 176 ms, LCP 176 ms, CLS 0.

**LCP is the headline**, which is the correct element to win: the page's most
important content paints first, and nothing waits on a showreel. The font is
preloaded from the marketing pages only (`MarketingFontPreload`), so app
screens never fetch it.

Absolute timings are localhost figures and shouldn't be read as field data.
CLS = 0, "LCP element is the `<h1>`", and the byte counts are the transferable
results.

---

## 8. Accessibility

**Lighthouse accessibility: 93 → 100** (desktop, production build). Best
Practices 100, SEO 100.

What was fixed:

- **`landmark-one-main`** — the old page returned a bare `<div>`. There is now
  one `<main>`, one `<h1>`, and eight `<h2>`s in reading order.
- **`color-contrast`, 24 failing elements → 0.** `--color-faint` (#8a968e)
  measures **2.87:1** on canvas and 3.07:1 on white — below AA, and it was
  carrying the old page's nav, footer, "Free. No ads. No tracking." and every
  struck-through row. The marketing layer uses `--color-quiet` (#6b6558,
  5.03:1 on paper / 5.79:1 on white). Two product chip colours were also near
  misses and got AA-passing text-weight equivalents: `--color-amber-ink`
  (#7d5109, 5.87:1 on amber-soft, up from 4.42:1) and `--color-ok-ink`
  (#256b3d, 5.50:1 on ok-soft, up from 4.30:1). Dot and meter *fills* keep
  the product's own colours — a filled shape only needs 3:1.
- **Visible focus.** `.kit-page a:focus-visible` gives a 2px pine ring at a
  3px offset; on the dark band it switches to paper, where pine would be
  invisible. Scoped by class, so the app's focus behaviour is untouched. All
  12 interactive elements are keyboard-reachable in DOM order.
- **The notation is never colour-alone.** Every mark carries an `sr-only`
  label with the same string `ItemRow.tsx`'s `statusLabel()` produces
  ("Covered", "Not yet packed — needs someone"), and the inline notation in
  the hero lead reads as "(covered by Nadia)", "(two of three covered)",
  "(needs someone)" in the accessibility tree. The meter has a `title` giving
  "2 of 3 covered".
- **Motion.** Verified with Chrome's `--force-prefers-reduced-motion`: of 27
  elements carrying an animation class, **0 animate and 0 are hidden** — the
  page simply renders finished. There is no scroll-jacking, no sticky
  pinning, no autoplay, and no focus or reading-order effect from animation,
  because nothing moves in or out of the flow.
- **No JavaScript required.** Every heading, paragraph, link and mock is in
  the server HTML (verified string-by-string against `curl` output). The page
  has no client components of its own; the only interactive elements are
  `<a href>`s.

---

## 9. Tests and validation

**Automated** — all green:
- `npx tsc --noEmit`
- `npx eslint .`
- `npm test` (7 files, 51 tests)
- `npx next build`

No tests were added. `vitest.config.mts` scopes the suite to
`src/lib/**/*.test.ts` — pure logic only, no jsdom, no component testing — and
this change is presentational: it adds no branching logic, no new pure
function, and touches no existing one. The one non-presentational change
(`offline-queue`'s dynamic import) alters module loading, not behaviour, and
is covered by the existing suite continuing to pass. Adding a component-test
harness to assert a marketing page's markup would be new infrastructure for a
weaker signal than the browser verification below.

**Manual, in a real browser** (headless Chrome 150, production build):
- Rendered at **320 / 360 / 390 / 768 / 1024 / 1440** — no horizontal overflow
  at any width, on either marketing page.
- **`/how-it-works` rendered both signed out and signed in** (the signed-in
  path probed by temporarily stubbing the user, screenshotted, reverted) —
  which is how the `AppHeader` width mismatch was found and fixed.
- Primary CTA (`/signup?next=/trips/new`), secondary door (`/join`), and
  `/login`, `/trust`, `/privacy`, `/terms` all resolve 200.
- Reduced motion, keyboard focus, heading order, landmark structure — §8.
- Before/after screenshots at five widths for `/` and two for
  `/how-it-works`; `fm-evidence-check` passes (7 pairs, none identical).

---

## 10. Remaining limitations

1. **The mobile page is longer than the one it replaces** — 9,337 CSS px at
   390 against 5,622 before. Roughly half of that is the content increase
   (nine capabilities that weren't there, at 16px body copy instead of
   13.5px), and roughly half is the system's deliberate air. It is an
   accepted trade, not an oversight: every entry is self-contained, and the
   first two screens carry the whole pitch, so a visitor who stops early has
   still understood the product. If it needs to come down, the honest cut is
   content — one entry — not tighter gaps; tightening the rhythm was tried
   and bought 170 px.
2. **`--color-faint` still fails WCAG AA everywhere else in the app** — 2.87:1
   on canvas, 3.07:1 on white. So do `--color-amber` on `--color-amber-soft`
   (4.42:1) and `--color-ok` on `--color-ok-soft` (4.30:1). This rebuild fixed
   them on the marketing surfaces with scoped tokens rather than redefining
   product tokens and restyling every authenticated screen in a landing-page
   PR. **The app-wide fix is real outstanding work**, and the values above are
   the measurements it needs.
3. **The OG cards still render in ImageResponse's bundled default face** while
   the landing page is set in Fraunces. The mark — the actual brand element,
   synced across five files — is unchanged and consistent, so nothing is
   broken; but a join-link unfurl and the front door now differ
   typographically. `src/lib/og-font.ts` already exists for custom faces in
   `ImageResponse` and would be the route. Left out deliberately: it is a
   separate, testable change to the highest-stakes brand surface in the
   product, and bundling it into this PR would risk the unfurl for a polish
   gain.
4. **`animation-timeline: view()` is Chromium-only at time of writing.**
   Firefox and Safari get the fully resolved page with no animation, which is
   the same thing a reduced-motion user gets, and is by construction the
   design's intended fallback rather than a degraded one. No polyfill is
   warranted for an effect this small.
5. **Absolute performance timings are localhost figures.** CLS, the LCP
   element identity and the byte counts transfer; the millisecond numbers do
   not.
6. The trio layouts (walkthrough steps, wrap-up panels) go three-across only
   from `lg:`. At 768 that makes the page taller than a three-column layout
   would; three ~230px columns of real UI were unreadable, which was the worse
   failure.

---

## 11. External assets still recommended

**None, and no video.** The one thing motion adds to this concept — a name
arriving against an item — is better done with the real DOM at real fidelity
than with a generated clip: it costs nothing, degrades honestly, cannot look
uncanny, and keeps the product rather than the generation technique as the
subject. There is no idea in this design that static layout plus real UI plus
a filling animation fails to carry, so no asset brief or shot plan was
written. (Decision recorded up front in `concepts.md` §Decision 3, not
retrofitted.)

The only asset that would improve the page is one this environment can't
produce honestly either: nothing. Photography would have to be either stock
(anonymous) or staged (invented), and both fail the truthfulness rule the
page is built on.

---

## 12. Final self-critique

Answering the brief's own questions, honestly.

**Could this exact design be used for an unrelated SaaS product after
changing the screenshots and headline?** No. The hero's lead sentence *is*
the product's notation — remove the dots and the meter and the sentence stops
parsing. Entry 03 draws the same row twice from two accounts, which only
means anything for a product that masks state per viewer. The kit-list object
is a packing object.

**Is the central visual idea specific to shared packing and social
coordination?** Yes — the page is a kit list, and the sections are its
entries. The nearest generic version of this idea (a numbered editorial
document) is a long way from where it landed.

**Does the page show cooperation rather than claim it?** Mostly. It shows a
gap staying honestly open, an offer that doesn't close it, a spare finding a
taker, and a household list editable by one and visible to all. The word
"together" appears in the product name and nowhere else in the copy.

**Does it explain the product before visual ambition becomes confusing?** Yes.
The eyebrow names the category in the first line, the lead demonstrates the
mechanic in the second, and the walkthrough is entry 02.

**Does the typography feel deliberately selected and directed?** Yes — a
specific optical cut of a specific face with a specific axis setting, and six
type steps with one ratio where there were ten sizes with none.

**Is every animation earning its cost?** They cost 0 KB of JavaScript and 0
main-thread work, and each one says the same thing the page says: this got
filled in. The weakest is `rule-draws`, which is decorative rather than
explanatory; it survives because it costs nothing and it makes the page read
as being written rather than laid out. That is a judgement call, not a
certainty.

**Does the copy contain specific human observations?** Yes, and most of the
best ones were already there and were kept.

**Does the page remain excellent without motion?** Yes, verified — it is the
same page, already resolved.

**Is privacy presented as evidence of product character rather than legal
decoration?** Entry 03 makes per-viewer masking the *subject* of a section,
which is the strongest version of this available; entry 07 is six checkable
facts in the page's own voice, not a footer.

**Does it look like a coherent piece of agency work?** It looks authored. The
paper/rules/serif system holds across both public pages, and the pacing is
deliberate rather than uniform.

**Is it actually better, or only more elaborate?** Better, and on measurable
grounds as well as aesthetic ones: accessibility 93 → 100, 26 KB lighter,
nine capabilities that were missing, one factual inaccuracy corrected, and a
layout that at 1440 no longer leaves 47% of the viewport empty beside a
single 768px column. The honest cost is the mobile length (§10.1). Compare
`before-landing-1440w.png` with `after-landing-1440w.png`: the old page is
one texture, the new one has a shape.

---

# Addendum — founder review, 2026-08-01

The founder reviewed the merged page (PR #110) live and left thirteen notes
across two passes. All thirteen are implemented here. This section records
what changed and why; where a decision reverses something above, the reversal
is the current state and the text above is the history.

## A1. The hero's dead space at wide widths

At 1440 the hero's text column ended 347px above the product column's bottom
edge, and with the section's own `pb-24` that left ~443px of blank paper
pooling in one corner before the dark band. Measured, not eyeballed.

The fix is composition, not padding: the hero grid gained a second row at
`lg:`, the product column spans both, and the two marker notes moved out from
under the mockup into the left column's row 2, bottom-aligned with it
(`lg:self-end`). That is the margin column §4's responsive rule always
described ("desktop adds a margin column for annotations") — until now the
annotations sat in the same column as the thing they annotate. The two
columns now end on the same line at 1440 and 1024, and the leftover reads as
air between two registers rather than a void at the foot of the page.

Row gaps are explicit margins rather than `gap-y`, so the stacked layout below
`lg:` keeps its exact previous spacing (40px, then 16px) — verified by
measurement at 390, not by inspection. A1 and A13 together also grew the left
column, which spends more of the same space.

## A2. The luggage-tag header is gone

The mark hung from a punched hole inside a white tag surface. Read cold it is
"a bullet point in a white box", and the box was the only white rectangle on
the page that wasn't a scrap of the product. Removed on both marketing pages;
`.punch` is deleted from `globals.css`. **This reverses §4's "paper tone +
rules + one punched hole"** — `concepts.md`'s design-system table is updated
so the tag doesn't come back later as the documented system.

## A3. Motion — four additions

All four keep the existing three gates: the HTML renders the finished state,
`@supports` admits the scroll-driven ones, `prefers-reduced-motion` opts
motion in rather than switching content off.

- **The hero sentence resolves on load** (~1.5s, one shot): the tent's dot
  takes ink, the meter fills to two of three, the mallet's ring arrives last
  and stays empty. Time-based, and deliberately **outside** the
  `@supports (animation-timeline: view())` gate — these elements are already
  in view, so scroll-timeline support has no bearing on them. `.lands` (the
  hero rows) was inside that gate by oversight and moved out with them, which
  is what its own comment always said it was for.
- **Night-before band choreography**: the four questions land in sequence,
  then the answering list settles, then the caption. Staggered by
  `animation-range` offset, never `animation-delay` — a progress-based
  timeline has no duration for a delay to work against. Two measured
  corrections: the list is a much taller box than a bubble, so an
  `entry`-relative start had it finishing before the last question; and below
  `md:`, where the band stacks, the thread is already above the list, so
  holding the list back only left an empty frame under its own label on a
  phone. The rows fade, not the `Screen` — fading the frame left a labelled
  white nothing on screen.
- **Scroll-aware numbered spine**: from `sm:` the 01–07 numbers stick to the
  top of the viewport and go to ink while stuck. Pure CSS via a **scroll-state
  container query** (`@container scroll-state(stuck: top)`), not a scroll
  progress range: a percentage range cannot know how tall a given entry is,
  and lit two numbers at once on the short ones. The colour change is
  deliberately *not* inside the reduced-motion gate — it is wayfinding state,
  like a focus ring; only its easing is. No JavaScript, so the landing page
  still has zero client components.
- **Cross-page view transitions**: `@view-transition { navigation: auto }`,
  rendered per page by `ViewTransitionOptIn` rather than from `globals.css`.
  Document-level scoping matters here: from `globals.css` it would opt the
  authenticated app in too, and with JavaScript off a server-action POST plus
  redirect *is* a cross-document navigation, so every no-JS tick on a packing
  list would crossfade. Because both documents must opt in, the app is
  untouched — verified on a page that doesn't render the component.

  **The one thing this needed that the brief didn't anticipate**: `next/link`
  performs a same-document router push, and a same-document navigation cannot
  start a cross-document view transition. Measured in a browser (a window
  property survived the click), not assumed. So `Landing.tsx`'s outbound
  links are plain `<a>` — the page has no client state to preserve and every
  one of them leaves for another standalone document. The cost is real and is
  the trade: no route prefetch, a full document load. Reverting those anchors
  to `<Link>` removes the transition and nothing else. Auth and legal pages
  keep `next/link` for their own cross-links, so those hops don't transition;
  their form-POST-plus-redirect journeys do.

## A4. Nine further review notes

- **The floating "COVERED" label** (all widths, not only 360). Root cause:
  `fills-in` was on the claimant chip alone, so until a row scrolled into
  range the chip was invisible *but still took its width* and the settled word
  beside it rendered adrift. The whole answer line now fades as a unit, which
  is also what the animation is for. Evidence:
  `docs/pr-assets/landing-polish/{before,after}-covered-{360,1024}.png`.
- **"Everyone picks up what they're bringing"** implied an obligation. Now
  people *can* put their name against something, and the list shows where
  things stand. Descriptive about people, not only about coverage.
- **Offer mechanics trimmed.** "An offer sits there as a question until
  someone takes it up; it never quietly counts as sorted" is several steps
  past a first-time visitor's question. The human story stays; the mechanics
  live in the product. The hero's margin note is one plain clause now.
- **The solo/group intro** said "none of the vocabulary for a group that isn't
  there" — designer-speak. The two lists beside it already show the idea.
- **The flat lantern became a tablet still on charge.** Charge tracking is
  real, so this stays honest; the seeded sample data is unchanged, because
  these mocks are illustrative, not screenshots.
- **"JavaScript" left the consumer copy.** The benefits stay in plain words.
  JS-off remains an architectural invariant (AGENTS.md) — it is just not
  something to say to someone deciding whether to try a packing list.
- **Entry 06 was text-heavy.** Each column's prose is two lines at most, and
  the gear list — which the closing sentence only asserted — is drawn as the
  suggestion row it actually is, in the same text-plus-`Screen` shape entry 03
  already uses. No new surface, no new radius.
- **The five-character code is shown, not just promised.** The mock offered
  only an ellipsised link while the copy mentioned a code, so a visitor never
  learnt its shape. Two letters then three digits, per AGENTS.md.
- **The hero lede is ledger lines.** One intro sentence, then the three facts
  as glyph-led rows. Setting the notation mid-prose put glyphs against
  punctuation ("the tent ●,") which reads as a typo; leading each line with
  its glyph keeps the teaching idea and loses the collision. `InlineMark`/
  `InlineMeter` became `LedgerMark`/`LedgerMeter` (they had no other caller)
  and the glyphs are `aria-hidden` — each line's words already say what its
  glyph says.

## A5. Verified

`npx tsc --noEmit`, `npx eslint .` and `npm test` clean. In a real browser at
1440/1024/768/390/360: the four motion behaviours, `prefers-reduced-motion`
(zero animations, page already resolved), JavaScript disabled (complete page),
and a landing → signup navigation confirmed as a genuine cross-document view
transition via a `pageswap` handler reporting `viewTransition` non-null.

**Not verified, and honest about it**: the reduced-motion path for the
cross-document transition itself is the `::view-transition-*` zero-duration
override, which is the mechanism Next's own guide recommends but which this
pass did not observe frame-by-frame. And the transition only fires in engines
that support cross-document view transitions; elsewhere the navigation is an
ordinary one.
