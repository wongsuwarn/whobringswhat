# AGENTS.md history

> **Covers:** text moved out of `AGENTS.md` on 2026-11-22 because it describes how things used to be, not how they are. Any rule in it that is still live was copied into `AGENTS.md` or `docs/agents/` first.
> **Read when:** you want to know why something changed. Do not treat anything here as a current rule.

## Original intro (superseded: the product is now Who Brings What)

# We Pack Together

Shared packing and planning for group trips. A trip holds lists; lists hold
items; people claim or are assigned items. The product's organising rule is
**the app should be exactly as complicated as the trip is** — a solo trip is a
plain checklist, a two-household camp gets coverage tracking and scoped lists,
and nothing in between leaks across.

## Original data rule (superseded 2026-11-22)

Replaced by the live-database rule in `AGENTS.md`. Kept here as a record only — do **not** follow it.

## The data is disposable

The linked Supabase project contains only made-up test data — a "Test Camping
Trip" with invented members and items. Nothing here belongs to anyone. Reset,
reshape, or delete rows freely; the schema and migrations matter, the contents
don't.

## Quick-add `assign_to` defaulting (superseded 2026-08-02)

Superseded by the removal of the `assign_to` dropdown from quick-add (see `docs/agents/items-rows-and-sheet.md`).

  **`assign_to` now defaults to the current user, not "Nobody yet"**
  (decided same day, from the friends actually using the Memorial
  Park event: they typed a plain number and hit Add without ever touching
  the dropdown, so the number kept becoming `quantity_needed` regardless of
  the fix above). `AddItemQuantityAssign`'s `assignTo` state seeds from
  `currentMemberId` rather than `""` whenever the select would actually
  render (`canAssign = assignableMembers.length > 1` — with only one
  assignable member there's no select to carry a default, so the state
  must stay `""` there or the visible label would claim "you're bringing"
  while the form still submits nothing for `assign_to` and the item lands
  as a group target regardless). A bare number + Add now reads as "I'm
  bringing N" by default; stating a real group requirement ("we need 5
  chairs") is the deliberate act of explicitly picking "Nobody yet" —
  correct but now the rarer, chosen case rather than the default.

## The Kit List rollout, slices 1–2 and 8 (finished)

The live rules from this rollout are in `docs/agents/visual-system.md` and `docs/agents/styling.md`.

The authenticated app is now migrating too, in the 9-slice rollout — the
whole colour/rule/face delta is a token-value change, not a component
rewrite, so it ships behind a `.kit-app` class on `<body>` (`globals.css`,
`layout.tsx`) rather than editing `@theme` directly: every Tailwind
colour/radius/font utility compiles to `var(--token)`, so overriding the
app's *existing* token values at that one scope root retheme the whole
product, and removing the class is a one-line revert for the duration of
the rollout. Slice 1 (tokens: ground, hairline, faint, radius-xl/2xl → 0,
--font-display → Fraunces with a 20px floor — the *face* named here is
history, superseded by Weather Slate's narrow Newsreader/Hanken/Plex boundary;
the structural work still stands)
landed first. **Slice 2**
(control-radius reclassification) landed next: the report's enumerated
33 control sites — a text input, textarea, select or primary/secondary
button still on the container radius scale — were each moved to
`rounded-lg` (inputs, textareas, secondary bordered buttons) or
`rounded-full` (primary filled CTAs, matching the dashboard's own
"Create a trip"/"Create an event" convention), and slice 1's temporary
`.kit-app :is(input, select, textarea, button).rounded-xl/2xl` stand-in
rule was then removed from `globals.css` since no control still needs
it. Several sites weren't in the report's enumeration (the report's grep
missed a `const field = "rounded-xl …"` string reused across multiple
`<input>`s in four files — `trips/[tripId]/edit/page.tsx`,
`NewGatheringForm.tsx`, `TripWhenFields.tsx`, `EventWhenFields.tsx` — and
`InviteCodeEntry.tsx` had a second, no-JS-fallback `<input>` alongside
its enumerated one) but were caught by grepping every `rounded-xl`/
`rounded-2xl` site for an owning `input`/`select`/`textarea`/`button`
tag before removing the stand-in rule, since the stand-in's CSS selector
would have silently protected them and removing it without fixing them
first would have been a real regression. A chunk of the original 33 were
already resolved by the time this slice started, because PR #115
("Migrate public pages to the Kit List visual system") independently
squared login/signup/join/forgot-password/reset-password's inputs to 0
radius as part of that front-door migration — those sites needed no
further change here. Later slices still handle the item sheet and
overlays. The final tidy-up slice (8) collapses `.kit-app` into `@theme` —
done; see the Styling section below for the finished, unified token state.
`.kit-app` no longer exists in the codebase.

## Earlier landing heroes

Earlier heroes, and why each went: a phone-frame mockup of the list screen
(dropped — a 240px chassis made the product's most recognisable object
illegible, and it evaporated below `lg:` where most visitors are); before
that a desktop browser-window frame; before that the "bento of together"
(three cooperative cards in the mark's own geometry), dropped because
visitors kept missing that the product was software at all — which is why
an abstract-geometry hero is not a fresh idea here, it is a documented
failure; before that a gear-tag-chips hero, and before that a
name-against-every-item pitch judged too narrow. The philosophy underneath
all of them is unchanged: cooperative packing across the whole trip, not one
mechanic.

## Original "Before you finish" and "Maintaining this file" wording

Run all three — the project is expected to stay clean:

```
npx tsc --noEmit
npx eslint .
npm test
```

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
