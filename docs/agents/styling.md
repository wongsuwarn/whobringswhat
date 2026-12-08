# Styling, typography and motion

> **Covers:** light-theme-only, cursor and hit-area rules, tokens and the Weather Slate palette, the three type roles and font loading, exceptions to colour rules, text wrapping, marketing motion, the front-door reveal, the product proof, and view transitions.
> **Read when:** before writing CSS/Tailwind classes, touching `globals.css`, fonts, colours, icons' hit areas, or any marketing animation.

Light theme only. Every component is built against a light canvas and has no
dark counterpart, so a `prefers-color-scheme: dark` rule would half-invert the
UI.

**The hand cursor on buttons comes from one `@layer base` rule in
`globals.css`, not from per-site utilities.** Tailwind v4's Preflight dropped
v3's `button, [role="button"] { cursor: pointer }`, so every button silently
fell back to the browser's arrow; that file now carries Tailwind's own
documented restoration, `:not(:disabled)` included so a disabled control keeps
the arrow. Don't add `cursor-pointer` to a new `<button>` — it's already
covered. What the base rule does **not** reach is a clickable element that is
neither a literal `<button>` nor carries `role="button"` (the latter doesn't
appear anywhere in this codebase's JSX) — concretely, `<summary>` disclosures
and `<label>`s wrapping a checkbox/radio. Every one of those needs its own
`cursor-pointer` utility, and — audited by computed style, not by reading the
selector — every `<label>`/`<summary>` in the app that carries one is
load-bearing: removing it drops the element to `cursor: auto` (`pointer` only
survives removal when the element happens to be nested inside an `<a href>`,
whose own default cursor is inherited — the exact fragility `AvatarCluster`'s
own `cursor-pointer` addition, two paragraphs below, protects against for the
one call site that isn't always inside a link). Of the utilities that predate
that audit, exactly one was ever genuinely redundant against the base rule:
`NewGatheringForm.tsx`'s trip/event toggle applies its shared `tabBase` class
to elements that already carry a pointer cursor of their own, so its own
`cursor-pointer` was removed (they were `<button type="button">` then and are
`<a href>` now — either way the default holds). Don't add `cursor-pointer` to a `<label>` or `<summary>` believing
the base rule already covers it — it doesn't, and stripping one is a real
regression, not a cleanup.

**Icon-only controls pad their hit area without enlarging the drawn glyph, via
matched padding + negative margin** (WCAG 2.2 target size; ItemRow's tick
control, TripTitle/list-page rename pencils, ItemSheet's edit/delete icons,
PasswordInput's eye toggle, GroupControls/GroupSections' X icons, and others —
audited 2026-08-02). The pattern: add `p-N` on the interactive element to
reach the target box (24x24 minimum; 44x44 for the tick control, the single
most-used gesture), then `-m-N` of the same magnitude on the sides that
shouldn't grow the flow footprint — padding expands the element's own
border-box (and therefore its `getBoundingClientRect()`, which is what
actually gets clicked/tapped), while the equal-and-opposite margin cancels
the added space back out of the surrounding flexbox, so the row's visual
layout doesn't shift. The drawn icon itself keeps its original fixed
`h-*`/`w-*` class throughout — only the wrapping `<button>`/`<a>` grows.
**This trick does not work on a native `<input type="checkbox">`** — its
`getBoundingClientRect()` stays pinned to its own `width`/`height` regardless
of padding (confirmed live on the People tab's dependent checkbox); pad a
checkbox's tap target by wrapping it in a sized, centered `<label>` instead
(clicking anywhere in the label toggles the nested input natively). If a
`peer-checked`-style sibling selector depended on that input being a direct
flex sibling, switch to a `group-has-[#id:checked]/name:` variant on a common
ancestor instead — wrapping the input in a label removes it as a direct
sibling, breaking the old selector.

Do not add an unlayered `body { background }` rule to `globals.css`: Tailwind
v4 emits utilities inside `@layer`, and unlayered author CSS beats layered CSS
regardless of specificity, so such a rule silently defeats the `bg-*` class set
on `<body>` in `layout.tsx`.

**The app and the public marketing pages (`/`, `/how-it-works`) now share one
token set in the same `@theme` block.** This is the finished state of the
9-slice "Kit List" rollout:
slice 1 extended the marketing pages' warm-paper/hairline/display-face
system into the authenticated app behind a temporary `.kit-app` scope class on
`<body>`, slices 2–7 recomposed every screen to match it, and slice 8 (the
"point of no return") collapsed that scope class directly into `@theme` —
`--color-canvas`, `--color-canvas-deep`, `--color-hairline`,
`--color-hairline-strong`, `--color-faint`, `--radius-xl`, `--radius-2xl` and
`--font-display` are now the app's one permanent set of values, and
`.kit-app` no longer exists anywhere in the codebase. Slice 8 also retired
four marketing-only tokens that slice 1's token move had already converged
onto identical values to their app equivalents — `--color-quiet` onto
`--color-faint`, `--color-rule` onto `--color-hairline-strong`,
`--color-amber-ink` onto `--color-amber-deep`, `--color-ok-ink` onto
`--color-ok-deep` — updating every marketing-page usage to the app token
name and deleting the duplicate declarations. Weather Slate later replaced
those values site-wide: the historical `--color-pine` family now carries slate
identity/action, while `--color-ok` and `--color-amber` retain completion and
gap/offer meaning. Nothing marketing-scoped redefines them.

**Weather Slate + Ruled Plan is the one whole-site foundation** (approved
2026-08-06; authoritative values in `src/app/globals.css`). Warm
paper is `#F3F0E8` with a 24px slate-at-7% graph grid; working sheets are
white; ink is `#20282D`; hairlines are `#D6D9D7`/`#B7BFC1`; identity/action
is slate `#4F7085`; completion is green `#2E7D4C`; gaps/offers are rust
`#8A5B20`; destructive action is red `#B83A34`. The historical Tailwind
`pine` token names remain to let existing composition inherit the swap, but
they now resolve to slate. `--color-canvas-deep` deliberately stays
`#ECEEEA` (the separate Field-echo decision), not the page ground. Preserve
flat ruled/sheet structure and priority through air/alignment; only functional
overlays express depth.

**Typography has exactly three roles.** `font-display` is Newsreader and is
used only at first contact (public display + full lockup) and for a named trip
or event, including Join's gathering name. Hanken Grotesk (`font-sans`, body)
is every working surface: shell, body, framework/object titles, lists, items,
forms, Account, Gear, Ops and dialogs. IBM Plex Mono (`font-mono`, `.stencil`)
is state captions, structural labels and capability codes. Do not broaden the
serif boundary to list/item/dialog headings. Public list names are object
titles and stay Hanken; trip/event names are Newsreader.

The three families are self-hosted under `public/fonts/` with OFL licences.
Hanken's latin + latin-ext variable subsets and metric-matched fallback remain
the working-copy foundation. Newsreader's normal variable latin subset loads
on demand (latin-ext only for accented gathering names). Plex's compact
400/500/600 latin files cover state/code text. `FontPreloads` in the root warms
Hanken and Plex 500 globally; it deliberately does not preload the much larger,
narrow-reach Newsreader file on screens that do not draw it. OG images use
`loadBrandOgFonts()` because Satori needs raw TTF bytes rather than the site's
WOFF2 files.

**One deliberate exception, and the only `text-faint/NN` in `src`: the
invite-code entry's placeholder** (`InviteCodeEntry.tsx`'s
`PLACEHOLDER_TONE`, `placeholder:text-faint/65` — approximately `#9ba1a5`,
2.61:1 on the white field, down from `text-faint`'s AA-passing value). Decided
2026-08-05: at the full AA-on-body-text value, "A B 3 2 1" set in
17px semibold mono read almost like a typed value. A format hint that a
keystroke replaces isn't persistent content, and the format doesn't depend
on it — each box carries its own `aria-label` and "Two letters, three
numbers." sits visibly above the row. Both branches (the OTP boxes and the
no-JS fallback input) share the one constant so they can't drift. Don't
normalize this back to a plain `text-faint` in a future contrast sweep; do
treat it as the exception rather than a precedent for lightening real
content. `join/page.tsx`'s own code input is deliberately untouched — same
five characters, but out of that decision's scope.

**`hover:border-pine hover:text-pine` is the app's default outline-button
hover, and the account page's Sign out button is a deliberate exception to
it** (decided 2026-08-05). Slate is the primary/identity colour, so
it overstates a low-stakes, reversible *exit*; signing out isn't destructive
either, so it must not borrow `text-danger` from the delete-account control
directly below it. That one button rests at `text-muted` and hovers to
`border-ink`/`text-ink` — the same neutral grammar the app's quiet controls
already use (`text-faint` → `hover:text-ink`). Don't fold it back into the
slate idiom in a consistency sweep, and don't read it as licence to restyle
the other outline buttons that legitimately keep the historical `pine` classes.

**A badly-wrapping line is fixed with `text-pretty`/`text-balance`, never by
rewording the copy or widening the measure** — the voice is a brand asset
(see `landing-and-marketing.md`) and a `max-w-[NNch]` is a deliberate reading measure, so both are
off the table for what is a wrapping problem. Try `text-pretty` first (it
only touches the last line, so it can't disturb widths that already read
well) and escalate to `text-balance` only when the tail is still lopsided.
Two call sites so far, each with the reasoning and the measured
before/after in its own call-site comment: `Landing.tsx`'s hero lead
paragraph (method in `.pr-assets/wpt-landing-copy-wrap/`) and `Entry`'s
statement `<h2>` in `landing-mocks.tsx`, whose display face changes can move
wrap points (`.pr-assets/wpt-hanken-typography/`). Both properties degrade to the unfixed
wrap where unsupported, so neither needs a fallback.

Hanken's metric-matched fallback is still load-bearing for working-copy CLS.
Re-derive its `size-adjust`/metric overrides with `canvas.measureText` if the
working face changes; measure body-length text because paragraphs are the
largest swap surface. React hoists `FontPreloads` links into `<head>`; verify
them from server HTML rather than a client-navigation document whose head may
retain an earlier route's resources.

The fallback `@font-face` (`"Hanken Grotesk Fallback"`, `src: local(...)`)
is declared as **two separate rules, one per weight** (400 →
`local("Helvetica")`/`local("Arial")`, 700 → their Bold faces), not one rule
with `font-weight: 400 800`. Confirmed live on the face this replaced: a
single ranged rule over a *static* local resource makes the browser believe
that one face already covers the bold end and skips faux-bold synthesis, so
every heading rendered plain unbolded in the fallback state — worse than no
fix at all. A weight range on a `@font-face` is only honest for a genuinely
variable resource (the real woff2, which does span 400–800 in one rule); a
static local font needs one rule per weight it should actually serve. The
overrides differ per rule *because* the size-adjusts do (98.9% regular,
95.1% bold, measured against each resolved local face): each override is
Hanken's own metric divided by its rule's size-adjust, so the product lands
back on the same 1.000 em ascent / 0.300 em descent in both and the two
weights' line boxes match the real face and each other. Probe with `local()`
that each name actually resolves before trusting a measurement — requesting
weight 700 of a family literally named "Helvetica Bold" silently resolves to
something else and gives a bold *narrower* than regular.

Marketing motion is CSS-first — no IntersectionObserver, and the two
marketing pages still have **zero client components** — and is written so
**the finished state is what the HTML renders**; the keyframes only take it
away and give it back. That is what makes JS-off, `prefers-reduced-motion`
and engines without the feature all land on a resolved page rather than a
frozen mid-state. Three kinds, and the split matters: **on load** (the hero
rows, the hero's ledger lines resolving) which must stay *outside* the
`@supports (animation-timeline: view())` gate, since those elements are
already in view and scroll-timeline support has nothing to do with them;
**scroll-driven** (`animation-timeline: view()`) for everything below the
fold — stagger those with `animation-range` offsets, never
`animation-delay`, which a progress-based timeline ignores; and the
**numbered spine**, a `@container scroll-state(stuck: top)` query rather
than a progress range, because a percentage range can't know how tall an
entry is and lit two numbers at once on the short ones.
`.kit-page`/`.kit-band` scope the marketing focus ring so the app's own
focus behaviour is untouched.

**The front-door reveal is one of two narrow inline-script enhancements on
the landing (`src/components/FrontDoorReveal.tsx` + globals.css's "THE
FRONT-DOOR REVEAL" section; the product proof below is the other)** —
Simon's chosen Concept A of the front-door reveal rework, re-sited as a
centred intro overlay: three packing facts print as hairline records, hold,
compact into the three parts of the mark, and dissolve to the landing. Read
that component's header before touching it; the mechanism is shaped entirely
by the floor it keeps. Four things that are load-bearing and easy to undo by
accident: (1) **the disappearance is owned by CSS**, a fill-mode `both`
dissolve, so a JS failure after election can't strand a visitor behind an
opaque curtain — the tidy script only adds `hidden` and the skip handler on
top; (2) **election is an inline script placed immediately above the overlay
markup**, verified in the *served* HTML rather than DevTools' DOM, because
React relocating it would let the landing paint before the curtain drops;
(3) **reduced motion is gated twice**, in `matchMedia` and by putting the
rule that lifts `display: none` inside `prefers-reduced-motion:
no-preference` — the two must agree; (4) **the two reveal-only faces
(Newsreader italic, IBM Plex Mono, subset to the exact strings, self-hosted
in `public/fonts/`) are deliberately not preloaded**, so a no-JS,
reduced-motion or returning visitor requests neither file. Every class is
`.wpt-reveal`-prefixed so `/how-it-works`, which shares this page's building
blocks, is untouched. Three traps found live, all about centring or pace:
`scale(calc((100vw - 48px) / 420))` is invalid — a length divided by a
number is still a length, and the whole transform silently does nothing, so
the fit steps are media queries; a 420px-wide stage in a `place-items:
center` grid sizes its auto track to 420 and overflows to one side, landing
15px off centre at 390px, so the stage is centred by absolute positioning
instead; and **centring the stage is not the same as centring the
content** — the settled composition (mark + line) and the manifest occupy
different parts of the stage, so the stage height is picked to centre the
*settled* frame and `wpt-reveal-rise` lifts the stage during the compaction
to centre the manifest beat too (Simon's review: the settled frame sat
visibly low). Pace is 5,400ms of sequence + a 600ms dissolve, arrived at
over three reviews by Simon (1,680+400 read as rushed, 3,100+500 still passed
too quickly at the end); **1,242ms of that is the resolved lockup standing
completely still** before the dissolve, which is a deliberate beat, not slack
— keep it if the sequence is ever retimed. **The resolve is the product name,
not the tagline**: this is the front door, so "We Pack Together" is the
primary resolution with "Everything fits." supporting it beneath, and the
opening manifest is three named people bringing three things to one shared
list rather than three abstract packing facts — which also makes the mark's
own meaning (three tones, three households) the same thing the manifest just
said. The name is set the way `LogoWordmark` sets it (brand face, bold, no
wrap, `--font-display`) but written out rather than composed from that
component, since `WORDMARK_RATIO` relates the wordmark to a mark *beside* it
and this is a stacked lockup. Evidence, including a standalone replayable
HTML built from the shipped CSS: `.pr-assets/wpt-frontdoor-reveal/`.

**`LandingProductProof` is one bounded three-beat scroll module, not the
landing's organising device.** On a wide/tall, motion-safe viewport its tiny
inline script pins one stable group-list specimen and crosses a fixed
activation line: need 3/two covered → Callum's spare offer (count stays 7/11)
→ Nadia's commitment (count moves to 8/11). The frame never dissolves; only
changed facts, row focus and the state pulse move. `productProofCovered()`
(`src/lib/landing-product-proof.ts`, unit-tested) owns every rendered count so
an offer can never cosmetically fill coverage. No JS, reduced motion, mobile
and short laptops get three complete static proofs in ordinary flow; the
pinned stage is `aria-hidden` because adjacent copy states every changing
fact. Keep that final half-viewport release runway, and never extend the
module beyond three beats or turn it into an autoplay loop. Decided (2026-08-06): the full six-second reveal and the proof's full focus/pulse
treatment intentionally coexist; assess them as one page before quieting
either.

`scripts/capture-screens.mjs`'s anonymous context pre-sets the reveal's
session key, and must keep doing so: the overlay is `position: fixed`, so it
sits over the page wherever the capture has scrolled to, and a *programmatic*
scroll never fires the pointer/key/wheel/touch that dismisses it — without
that line the reveal photographs itself on top of the landing's closing
section.

**Cross-document view transitions are opted into per page by
`ViewTransitionOptIn`, never from `globals.css`.** `@view-transition` is
document-level and can't be selector-scoped, so a global one would opt the
authenticated app in — and with JS off a server-action POST plus redirect
*is* a cross-document navigation, which would crossfade every no-JS tick on
a packing list. Both documents must opt in for a transition to happen, which
is what keeps the app out of it. The non-obvious part: **`next/link` is a
same-document router push and cannot trigger one** (measured, not assumed),
which is why `Landing.tsx`'s outbound links are plain `<a>` with a file-level
`no-html-link-for-pages` disable explaining the trade — full document load,
no prefetch, in exchange for the transition.
