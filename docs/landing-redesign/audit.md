# Audit of the existing landing page

Phase 2. The page was run locally (`next dev`, port 3017) and inspected at
360, 390, 768, 1024 and 1440 CSS px. Screenshots are committed under
`docs/pr-assets/landing-redesign/before-*.png`. A production build was made
and served (`next start`) to measure real transfer weight, and Lighthouse was
run against it.

Being blunt, as instructed. The page is **well written and badly composed.**

---

## 1. The five-second test

Load it at 1440 and read only what's above the fold:

> SHARED PACKING LISTS FOR TRIPS & EVENTS
> **Know who's bringing what — and what's still missing.**
> One shared list the whole group can see…
> [Create a trip or event] · Free. No ads. No tracking.
> *(a 240px phone showing a list)*

**This passes.** In five seconds you know it's a shared packing list, that
it's free, and roughly what the screen looks like. That is genuinely more than
most software landing pages achieve, and the headline is a good one — it names
both halves of the value ("who's bringing what" *and* "what's still missing")
in eleven words.

What fails is everything after five seconds: there is no reason to keep
reading, because nothing changes. See §3.

## 2. Distinctiveness — the central failure

**Could this design be transplanted to another product by swapping the
screenshots and the headline? Almost entirely, yes.** Structurally it is:

- a centred `max-w-3xl` (768px) column, unchanged for the whole page;
- eight sections separated by an identical `mt-14` gap;
- five of the eight are a `rounded-2xl border border-hairline-strong
  bg-surface` card;
- every heading is `font-display text-[20px] font-bold`;
- every paragraph is `text-[13.5px] leading-relaxed text-muted`;
- every mock is the same `MockRow` at the same size in the same white card.

At 1440 (see `before-landing-1440w.png`) the column occupies **53% of the
viewport** and the remaining 47% is empty canvas, top to bottom. There is no
full-bleed element, no change of measure, no change of scale, no asymmetry, no
moment where the page raises its voice. Scroll it fast and it is one texture.

This is the founder's "identical alternating text-and-screenshot sections"
anti-pattern arrived at honestly — not by copying a template, but by applying
one card recipe eight times.

The genuinely distinctive elements that *do* exist are tiny and easy to miss:
the highlighter stroke under "still missing", two marker arrows in the right
margin at `lg:` only, and one upward marker arrow near the closing CTA. They
are good ideas at 3% of the volume needed to register as an art direction.

**Verdict: the visual system is the thing to throw away.** Not the copy.

## 3. Information hierarchy and pacing

Eight sections, all the same weight:

| # | Section | Card? | Heading size |
| --- | --- | --- | --- |
| 1 | Hero | – | 40px |
| 2 | Sound familiar? | 2 cards | 20px |
| 3 | Works for an afternoon, too | card | 11px stencil |
| 4 | How it works | – | 20px |
| 5 | Grab on the way out | card | 11px stencil |
| 6 | Exactly as complicated as the trip is | 2 cards | 20px |
| 7 | It carries over | – | 20px |
| 8 | Closing CTA | card | 20px |

Sections 3 and 5 are structurally identical (`1fr 240px` grid, stencil
heading, prose left, two mock rows right) and sit four sections apart, which
reads as a repeat rather than a rhyme. Sections 2, 6 and 7 are all
"heading + grid of cards + a trailing 13.5px paragraph".

The two strongest ideas on the page — **"Sound familiar?"** (the chat→list
before/after) and **"Exactly as complicated as the trip is"** (solo vs four
households) — are given exactly the same prominence as "Grab on the way out".
The first is the recognition hook the whole brief is built around; the second
is the product's organising principle. Both are buried in the queue.

**Retain the ideas, promote them, and stop giving everything else equal
billing.**

## 4. Product accuracy — the page's real achievement

Checked every claim against the code. **Nothing false was found.** More than
that, the page is *carefully* true in ways that would be easy to get wrong:

- someone else's settled item uses `MockRow state="covered"` (solid muted dot,
  no tick, no strikethrough), correctly reflecting per-viewer packed-status
  masking — `state="done"` is reserved for solo rows;
- the offer row uses a dashed ring and never closes a gap;
- household lists are described as "visible to the whole group, editable only
  by them", never "private";
- gear is "your own gear list", never "private";
- no template fork counts, no user numbers, no testimonials;
- the mocked group trip uses `TripNav`'s **group-trip** labels ("Group lists"/
  "My stuff"/"Who's coming"), not the solo ones.

This discipline is the single most valuable asset in the file and the redesign
must inherit it wholesale. The doc-comment at the top of `Landing.tsx` that
records *why* each of those rules exists should survive in some form.

**But the page is a year out of date on what the product is.** Absent
entirely: the asks board, meals and dietary notes, personal lists, the
Needed→Committed→Packed rail, offline ticks, live sync, vague dates, wrap-up
and gear returns, and packed-status masking as a stated promise rather than an
implementation detail. See `product-truth.md` §"What the current landing page
misses". The strongest *trust* material in the product — "only the person
carrying it can see they've packed it" — is on the page only as a rendering
constraint on a mock nobody will decode.

## 5. Typography

- Display: `Futura, "Avenir Next", var(--font-jost), "Century Gothic",
  "Trebuchet MS", sans-serif`. Geometric, wide, and — this is the problem —
  **exactly the register the anti-pattern list calls out** ("interchangeable
  geometric sans-serif typography"). It also renders very differently for the
  ~90% of visitors without Futura, who get Jost.
- Body: the system stack.
- The type *scale* is the bigger issue: 40 / 20 / 15 / 13.5 / 13 / 12.5 /
  11 / 10.5 / 9 / 8.5 px. Ten sizes, most within a few pixels of each other,
  with no ratio. Below 13px there are five distinct sizes doing barely
  distinguishable jobs.
- Only one weight is used for emphasis (`font-bold`), and headline size never
  exceeds 40px.

**Verdict: replace the display face and collapse the scale.** The `.stencil`
mono label is the one type idea with genuine character and should survive.

## 6. Colour

The product palette (pine / ok / amber / dashed) is meaningful *inside the
app* and the page reuses it correctly. As a **marketing** palette it is
under-powered: `--color-canvas` (#f6f8f3) and `--color-surface` (#ffffff) are
1.5% apart in luminance, so eight bordered white cards on a near-white ground
produce almost no figure/ground contrast. Pine appears only on the two CTA
buttons and a few 11px labels. The page has no colour presence at all beyond
"pale".

Product semantics must not change. A **marketing-scoped** ground with real
contrast, plus product colour used only where it means something, is the fix.

## 7. Mobile execution

At 390px the page is **5,622 CSS px tall** (`before-landing-390w.png`). Every
section becomes a full-width stack of the same card; the hero mockup loses its
frame at `<lg:` and becomes a plain card, so the strongest visual object on the
page is weakest exactly where most visitors are. The three marker annotations
— the page's only hand-authored flourishes — are `lg:`-only and never render on
a phone at all.

**Mobile currently gets a strictly worse version of a weak desktop page.**
The brief's "design mobile and desktop together" is not met.

At 768px specifically the hero is at its worst: the phone chassis has already
been dropped but the two-column split hasn't kicked in, so a full-width
mockup card floats alone in a tall gap under the headline.

## 8. Accessibility

Lighthouse (desktop, production build): **Accessibility 93, Best Practices
100, SEO 100, CLS 0.** Two real failures:

1. **`color-contrast` — 24 elements.** `--color-faint` (#8a968e) measures
   **2.87:1** on canvas and **3.07:1** on white. It is used for the header
   nav links, "Free. No ads. No tracking.", "Been given a code?", the footer,
   category headers and every strikethrough row. WCAG AA needs 4.5:1 for this
   text size. The `GapChip` (amber #96620e on amber-soft #f6ecd8) measures
   **4.42:1** — a near miss, still a fail.
   *This is a product-wide token, not a landing-page bug.* The redesign fixes
   it on the marketing surfaces with a scoped token; the app-wide occurrence
   is flagged in the implementation report as follow-up work, not silently
   left as "fine".
2. **`landmark-one-main`** — the page has no `<main>`. `Landing.tsx` returns a
   bare `<div>`. Trivial to fix and worth fixing.

Otherwise sound: semantic headings, real links (no click-handling divs),
decorative SVG correctly `aria-hidden`, no autoplay, no motion beyond a 0.5s
entry animation that is already behind `prefers-reduced-motion: no-preference`.

## 9. Performance

Measured against `next start`, not intuition.

| | |
| --- | --- |
| HTML | 87.7 KB |
| CSS | 9.6 KB (1 file) |
| **JS** | **259 KB compressed across 13 chunks** |
| CLS | 0 |

**The 259 KB is the finding.** The landing page contains *zero* client
components of its own — it is pure static JSX. The weight arrives because
`OfflineProvider` is mounted in the **root layout**, and it imports
`src/lib/offline-queue.ts`, which has a top-level
`import { createClient } from "@/lib/supabase/client"`. That pulls the whole
supabase-js browser client — auth, realtime *and* postgrest — into a chunk of
**63 KB compressed / 241 KB raw** (`016ytplh7ev6f.js`, verified by grepping the
served chunk for `GoTrue`/`postgrest`/`realtime`), shipped to every signed-out
visitor of a marketing page that will never make an authenticated request.

The fix is surgical and is not a redesign of anything: make the supabase
import inside `replayQueue` dynamic, so it loads only when there is actually a
queued tick to drain. `readQueue` is pure `localStorage` and needs nothing.

Also worth noting: the page fetches `/join`, `/trust`, `/signup` and `/login`
as RSC prefetches on load — five extra requests before the visitor has moved
the mouse.

## 10. Consistency with the authenticated product

Good, and arguably too good. The page is built from app tokens, app colour
semantics and app-shaped rows, which is why it is accurate — and also why it
looks like a settings screen rather than a front door. The founder's brief
explicitly sanctions a marketing layer for exactly this. The rule to keep is
narrower than "look like the app": **the product's *notation* — the dot
states, the coverage meter, the avatar chip — must stay pixel-honest.**
Everything around that notation is free.

## 11. Does it feel human-authored?

Partly, and unevenly. The **copy** is unmistakably human: "who's got the
speaker", "do we have 3 sleeping bags or 2??", "the ice packs still in the
freezer", "two lighters isn't enough", "Plan it together on the sofa, or let
one of you quietly sort the lot". That last line in particular understands
something about groups that no template would produce.

The **layout** reads as generated: uniform gaps, uniform cards, uniform type,
one recipe repeated. A reader's impression is "a careful engineer wrote this",
which is accurate and is not the impression the brief asks for.

---

## Retain / reconsider / remove

### Retain, unchanged
- **The copy's concreteness**, wholesale. It is the best thing here.
- **Every truthfulness rule** in `Landing.tsx`'s doc comment, and the doc
  comment's habit of recording *why*.
- **"Been given a code? Join with it"** — `/` is the only page someone told
  five characters aloud would think to try. Non-negotiable.
- **"Free. No ads. No tracking." + the `/trust` link**, and the "sees your
  name, never your email" reassurance.
- **`/signup?next=/trips/new`** as the single primary action; join secondary.
- The **`.stencil`** mono label — the one distinctive type idea.
- **Illustrative UI, honestly framed** — no captured screenshots passed off as
  evidence; the URL pill inside the frame that stops it reading as a
  downloadable app.

### Reconsider
- **The phone frame.** The reasoning that put it there is sound (people pack
  with a phone in hand) but the execution shrinks the product's most
  recognisable object to the point of illegibility, and it evaporates below
  `lg:`. Keep the *idea* that this is a phone-shaped product; stop using a
  240px chassis to say so.
- **"Sound familiar?"** — right instinct, wrong prominence and slightly wrong
  execution. Four chat bubbles in a bordered card is a small illustration of a
  large feeling. It should be the loudest thing on the page after the
  headline.
- **The three-step walkthrough.** Necessary, correct, and currently competing
  with everything else for attention. It belongs in the calm explanatory
  second layer, not in the middle of the emotional argument.
- **`landing-mocks.tsx`'s shared ownership with `/how-it-works`.** Any
  restyling of the mocks moves both pages. That coupling needs an explicit
  decision, not a side effect — taken in `concepts.md` §Decision 2.

### Remove
- The **uniform `mt-14` + `rounded-2xl border bg-surface` card system**, in its
  entirety. It is the anti-pattern.
- The **`max-w-3xl` single column** as the page's only measure.
- The **geometric display face** as the brand's marketing voice.
- **"Works for an afternoon, too" and "Grab on the way out" as two structurally
  identical sibling sections** — one of them should change form or fold into
  something else.
- The **`lg:`-only marker annotations** as currently placed: either the
  annotation idea earns a place at every width, or it goes.
- The **ten-step type scale**.
- **`.hero-cell` / `.hero-cell-2` / `.hero-cell-3` / `.caret-blink` in
  `globals.css`** — `hero-cell-2`, `hero-cell-3` and `caret-blink` are already
  dead (survivors of the deleted bento hero; `grep` finds no user). Dead CSS
  goes with the rewrite.

---

## The thesis carried into Phase 3

The old page's problem is **structural, not cosmetic**: one measure, one
scale, one card, one rhythm, eight times. Its achievement is **factual and
verbal**: concrete observed detail, and a set of honesty rules enforced down
to which dot a mock row is allowed to draw.

So the redesign's job is not to write better copy — it is to build a visual
system with genuine pacing and a genuinely distinctive surface, and then pour
the existing copy's *voice* into it while updating its *content* to the
product as it actually is now.
