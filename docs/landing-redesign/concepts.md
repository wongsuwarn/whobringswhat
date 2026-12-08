# Three creative directions, scored, and the one chosen

Phase 4–5. Written after `product-truth.md` (what the product is),
`audit.md` (the old page's structural failure and verbal achievement) and
`references.md` (four principles worth carrying).

The three directions below differ at the level of **what the page fundamentally
is** — an object, a conversation, or a span of time — not by palette.

---

## Direction A — **The Kit List**

> *The page is the thing the group already keeps: a kit list, printed.*

**Core idea in one sentence.** Build the page as a physical kit list — punched
tag, hairline rules, a tick column, entries numbered, notes in the margin —
so that reading down the page and reading down a packing list are the same
gesture.

**The opening experience.** A luggage-tag header with the mark hanging from a
punched hole, then an eyebrow ("Shared packing lists for trips & events"), then
an antithesis headline at display scale, then the lead sentence with the
product's *own notation set inline in the prose* (mymind's device): the solid
dot, the coverage meter and the empty ring are read as words. Immediately
beneath, the real list screen at **1:1 scale**, phone-width, centre-staged on
the paper (cash.app's composition) — legible rows, not a 240px toy.

**Typographic character.** A soft optical serif for display (warm, slightly
cut-by-hand, not literary), the existing mono `.stencil` for labels and
annotations, the system stack for body. Six type steps with a real ratio,
replacing ten sizes with no ratio.

**Visual system.** Warm paper ground. **Rules, not cards** — radius is
reserved for the three things that genuinely are round (a device screen, an
avatar, a button); everything else is square and divided by hairlines. One
full-bleed dark-paper band for pacing. Marginal annotations promoted from
`lg:`-only decoration to a real, every-width annotation idiom.

**Role of real product UI.** Maximal and literal. The product's notation is
the page's *illustration system*: it appears inline in sentences, as the
hero's centrepiece, and between rules in each section. Nothing is drawn that
the app cannot render.

**Motion language.** Filling-in only: a name arrives against an item, a
coverage bar fills, a tick lands. CSS scroll-driven (`animation-timeline:
view()`), zero JavaScript, finished-by-default in the HTML so no-JS and
reduced-motion see the completed state.

**How recognition is created.** The object itself. Every one of these groups
already keeps this list — in Notes, on the fridge, in a spreadsheet. The page
is a better-looking version of a thing they own.

**How trust is created.** Craft that isn't slick. Paper and rules read as
*made*, not *generated*; nothing glows, nothing floats. And the trust facts
are set as a printed list of plain statements — the least decorated block on
the page.

**Principal risk.** Paper metaphors can go twee (rope, kraft textures, faux
staples), and a page that is literally a list risks re-creating the monotony
the audit is fixing. Mitigation is a hard rule: the paper idiom is expressed
only through *rules, a tick column and a punched hole* — no textures, no
skeuomorphic shadows — and pacing varies deliberately section to section.

**Fit.** Strong. The product's own brand history already reaches for "printed
gear tag"; the mark is three bags that make one rounded square, which is a
packing object, not a software metaphor. A list is natively vertical, so the
concept is *mobile-first by construction* — which is where the old page is
weakest.

---

## Direction B — **Answered**

> *The page is the group chat's unanswered question, getting answered.*

**Core idea.** Open on the sentence these groups actually say — *"Who's got
the speaker?"* — at enormous scale in white space, unanswered. Scroll, and the
half-remembered fragments around it ("I thought Sophie was bringing it", "3
sleeping bags or 2??", "did anyone pack the mallet") snap into rows of a real
list with names against them. The whole page is a sequence of real questions
each resolving into an answered row.

**Typographic character.** A heavy grotesque, question and answer set as a
typographic pair — the question loose and large, the answer tight and small,
so the *shape* of the page carries the argument.

**Visual system.** Near-white, near-empty. Fragments live in a shallow
z-space; resolution is a settling into alignment rather than a transition.

**Role of real product UI.** Deferred. The product appears as the *resolution*
of each fragment, which means the first screen shows no product at all.

**Motion language.** Central and load-bearing: the fragments must move, or the
concept doesn't exist.

**Recognition / trust.** Recognition is the highest of the three — it is
literally their words. Trust is the weakest: quoting a user's chat back at
them at 100px is a device advertising uses, and a fabricated chat thread is
explicitly on the founder's anti-pattern list. It is a very fine line between
"we've heard this" and "we wrote this for you".

**Principal risk.** Two. (1) The founder's own hypothesis, executed literally,
lands close to a fake-group-chat ad. (2) It is the concept most dependent on
motion, which means the JS-off/reduced-motion/no-`view()` fallback is not a
degraded version — it is a *different page*, showing scattered fragments with
nothing to resolve them, or showing the resolved state with no argument left.
The brief's invariant makes the fallback the real design, and the real design
here is weak.

**Fit.** Medium. The idea is right; as the page's *whole structure* it is
fragile.

---

## Direction C — **Departure Morning**

> *The page is one trip, from "shall we do it again?" to "everything's home".*

**Core idea.** Time is the spine. Six moments — *six weeks out · the week
before · the night before · the morning · mid-trip · after* — each showing the
feature that belongs to that moment: vague dates, lists and coverage, offers
and asks, grab-on-the-way-out and offline ticks, next-time notes, wrap-up and
gear returns.

**Typographic character.** Editorial: a dateline label above each moment, a
statement, a short paragraph. A visible timeline spine.

**Visual system.** A progress rail down the page; light shifting from
planning-blue through departure-amber to evening-warm as the trip proceeds.

**Role of real product UI.** High, and unusually well-motivated — each moment
shows the screen that genuinely exists at that moment.

**Motion.** The spine fills as you scroll; each moment lights when reached.

**Recognition / trust.** Recognition is good but *delayed* — a timeline has to
be read before it is recognised. Trust is high: it is the most accurate
possible description of the product, because the product really does have a
lifecycle and really does keep working after the car door shuts.

**Principal risk.** Comprehension. A visitor with ten seconds sees a timeline
and doesn't yet know what the software *is*. It also commits the page to six
roughly-equal sections, which is the old page's failure mode in a new costume.
And the shifting-light system quietly reintroduces gradients.

**Fit.** Medium-high as *content*, weak as *structure*. Its best idea — the
product doesn't end at departure — is a section, not a page.

---

## Scoring

1 = poor, 5 = excellent. Scored against the brief's own criteria.

| Criterion | A · Kit List | B · Answered | C · Departure Morning |
| --- | :---: | :---: | :---: |
| Immediate comprehension | **5** | 3 | 2 |
| Recognition | 4 | **5** | 4 |
| Trust | **5** | 3 | 4 |
| Distinctiveness | **5** | 3 | 4 |
| Human authorship | **5** | 4 | 4 |
| Emotional warmth | 4 | 4 | **5** |
| Product accuracy | **5** | 4 | **5** |
| Adaptability to mobile | **5** | 2 | 4 |
| Accessibility | **5** | 2 | 4 |
| Performance | **5** | 3 | 4 |
| Feasibility in this stack | **5** | 3 | 4 |
| **Total (55)** | **53** | 36 | 44 |

Notes on the low scores, since a table can hide reasoning:

- **B, mobile 2 / accessibility 2 / performance 3.** Fragments resolving into
  alignment needs horizontal room the phone doesn't have; the mechanism is
  either JS or a `view()` timeline that must not be load-bearing; and a
  meaningful visual sequence needs a text equivalent that, once written,
  makes the sequence redundant.
- **C, comprehension 2.** Not a criticism of the writing — a criticism of
  putting a timeline in the first ten seconds when the visitor doesn't yet
  know what the software is.
- **A, warmth 4.** The one place A is beaten. Paper and rules are calm and
  credible but cooler than C's lit-window ending. Mitigated by grafting (see
  below).

---

## Decision: **Direction A — The Kit List**

Chosen because it is the only direction that is simultaneously the most
comprehensible *and* the most distinctive — normally a trade — and because it
is the only one whose mobile execution is stronger than its desktop
execution rather than a stacked afterthought. It also carries every reference
principle worth carrying: notation-in-prose (mymind), centre-staged product
(cash.app), display serif on a paper ground (daylight), rules-not-cards
(oatly), pacing by variation (cosmos, apple), page-as-object (teenage
engineering).

It is neither the safest concept (that is a tidier version of the current
page) nor the most spectacular (that is B).

### Two grafts, taken deliberately

An agency doesn't discard the runners-up; it takes their best organ.

1. **From B — the antithesis opening.** The headline is a two-line
   recognition pair rather than a feature statement, and the eyebrow does the
   "what is this" job (Apple's eyebrow/statement hierarchy). B's *mechanism*
   (drifting fragments) is rejected; B's *insight* — that recognition
   outperforms description in the first two seconds — is kept.
2. **From C — the lifecycle as section order.** The page's middle runs
   roughly in trip order: the chat → getting people in → who's bringing what →
   how complicated it needs to be → the morning → after. C's timeline spine,
   dateline labels and shifting light are rejected; its *sequence* is kept
   because the product genuinely has one.

### What is explicitly rejected, and why

- **B as a whole:** its fallback state (no JS, reduced motion, no `view()`
  support) is not a degraded version of the design — it is a different and
  weaker page. In a codebase whose JS-off behaviour is a permanent
  architectural invariant, that disqualifies it.
- **C as a whole:** it delays comprehension past the ten-second window and
  commits to six equal sections, which reproduces the audit's central finding
  in new clothes.
- **A fourth direction considered and dropped before scoring: "Everything
  fits" made literal** — three tonal blocks converging into the mark's
  rounded square, then becoming the list. Dropped without scoring because
  `AGENTS.md` records that this product *already shipped* an abstract
  three-coloured-blocks hero (the "bento of together") and removed it
  precisely because visitors missed that the product was software at all.
  Repeating a documented failure is not a concept.

---

## Decision 2: what happens to `/how-it-works`

`landing-mocks.tsx` is shared between `Landing.tsx` and
`src/app/how-it-works/page.tsx`. Three options existed; picking by accident
would be the bad outcome, so it is decided here:

1. Restyle the mocks in place and leave `/how-it-works`'s own chrome alone →
   the mocks move, the page around them doesn't, and it looks half-migrated.
2. Build new marketing components and leave `/how-it-works` on the old mocks →
   two visual worlds inside one public page set.
3. **One marketing system across both pages.** ← chosen.

`/how-it-works` is 90% the same six blocks in the same voice; it exists
because an invite-link user can never reach `/`. Two front doors to the same
explanation must look like the same building. It adopts the paper ground, the
type scale and the rebuilt mocks; it keeps its own structure (page-level `h1`,
no hero, no closing CTA) and keeps rendering `AppHeader` when signed in.

## Decision 3: no video

Considered and declined in one line, per the brief's instruction not to force
it: the one thing motion adds here — *a name arriving against an item* — is
better done with the real DOM at real fidelity than with a generated clip,
costs nothing, degrades honestly, and cannot look uncanny. There is no idea in
this concept that static layout plus real UI plus a filling animation fails to
carry, so no asset brief is written. (Recorded again in the implementation
report under "any external asset still recommended".)

---

## The design system this direction commits to

Small and explicit, as the brief asks. Full token values and rationale ship in
`globals.css`; this is the shape.

| | Rule |
| --- | --- |
| **Display type** | One optical serif, display cut, self-hosted, latin only. Used for headline, section statements and the numbered entry titles — nowhere else. |
| **Label type** | The existing `.stencil` mono caps. Survives from the old page; it is the one type idea with character. |
| **Body type** | The system stack, at 16px — up from 13.5px. |
| **Type scale** | Six steps, fluid: display-xl, display-l, lead, body, small, label. Ten sizes with no ratio become six with one. |
| **Spacing** | Rhythm keyed to the list: hairline between entries, thick rule + large air between sections. Section air varies deliberately (hero and closing breathe; the evidence list is dense). |
| **Colour** | Marketing-scoped paper ground and an AA-passing quiet ink, in **new** token names. Product semantics (pine/ok/amber/dashed) are never redefined and are used only where they carry product meaning. |
| **Border & radius** | **Rules, not cards.** Radius only on: a device screen, an avatar, a pill CTA. Everything else square, divided by hairlines. |
| **Surface & texture** | Paper tone + rules. No noise images, no gradients, no shadows except the single device moment. (This row said "+ one punched hole" until the founder review of 2026-08-01 removed the luggage-tag header — see `implementation-report.md` §A2. Don't reinstate it from this table.) |
| **Product-UI framing** | Real notation, real scale, sitting directly on the paper between rules. Exactly one framed device, in the hero. |
| **Icons** | The app's own idiom (24 viewBox, 2.2 stroke, round caps) plus the hand-drawn marker arrow, promoted to an every-width annotation system. |
| **Motion** | Filling-in only. CSS scroll-driven, no JS. Finished-by-default in HTML; `@supports` and `prefers-reduced-motion` gate the animation *on*, never the content off. |
| **Responsive** | One vertical object at every width. Desktop adds a margin column for annotations; it does not change the layout's identity. |

### Copy rules inherited wholesale from the old page

Not up for redesign — carried forward from `Landing.tsx`'s doc comment and
`product-truth.md` §"The claims this page may make":

- Someone else's settled item is **"covered"**, never a tick-and-strikethrough.
- An offer never closes a gap.
- Household lists are "visible to everyone, editable only by them" — never
  "private".
- Gear is "yours" — never "private" without the whole sentence.
- No fork counts, no user numbers, no testimonials, no invented anything.
- `/signup?next=/trips/new` primary; join secondary; **"been given a code?" →
  `/join` survives**.
- "Free. No ads. No tracking." stays true — no analytics, no third-party
  scripts, and the display face is self-hosted rather than fetched from a font
  CDN partly for that reason.
