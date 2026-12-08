# Kit List visual system and screen composition

> **Covers:** how public pages and app screens compose on the paper ground (ruled sections, `SectionHeader`, white list material, air, alignment), and which elements stay cards.
> **Read when:** before adding or restyling a screen, panel, section or button shape.

**The Kit List visual system now covers every public page, not just `/` and
`/how-it-works`.** `/trust`, `/privacy`, `/terms`, `/login`, `/signup`,
`/forgot-password`, `/reset-password`, and both join doors (`/join`'s code
entry and `/join/[token]`'s preview card) all render on `--color-paper` with
display-weight headings and hairline rules — the app's older `font-display`/
`text-muted`/`--color-canvas` look is gone from all of them. `JoinShell`
dropped its rounded card (`rounded-2xl border bg-canvas`) for a `Rule`-divided
frame, since a boxed panel on paper is the exact "new card section" the
landing rebuild replaced; `GoogleSignInButton`, `JoinCard`, `JoinCodeCard`,
`JoinSignIn` and `JoinIdentity` moved to `rule`/`quiet`/`amber-ink` tokens and
pill-radius buttons for the same reason — they're shared by both join doors
and by login/signup, so restyling one without the other would have shipped a
half-migrated screen. Legal-page prose (`trust`/`privacy`/`terms`) was
restyled only — wrapper elements and classNames changed, no sentence was
reworded.

Control radius convention (still live, from the Kit List rollout's slice 2): text inputs, textareas, selects and secondary bordered buttons use `rounded-lg`; primary filled CTAs use `rounded-full`. Don't put a control back on the container radius scale (`rounded-xl`/`rounded-2xl`). The rollout narrative is in `docs/history/agents-md-history.md`.

**Slice 5 — the trip page — is the one slice that was design rather than
migration** (report §4.4/§9 limitation 1 identified the problem and
explicitly did not solve it), and the answers it settled are the brief for
every remaining panel-stack screen (People, Meals, Asks, Mine, gear,
account):

- **A section is a caption and its content on the paper.** `SectionHeader`
  (`src/components/SectionHeader.tsx`, promoted out of `(tabs)/page.tsx`)
  is the primitive: a stencil caption with a hairline running to the right
  margin, plus an optional `trailing` note/quiet control at the end of that
  rule. No fill, no outline, no radius. The trip page's old stacked panels
  are now sections and inline rows.
- **Anything with a control is a ruled section, never a marketing-style
  margin note.** The old account-wide first-time aside was removed when the
  invite-to-first-contribution flow became one short, derived-state prompt;
  fuller commitment/offer teaching now lives in that prompt's quiet native
  disclosure and at the item decision surface. `HandArrow` remains in
  `icons.tsx`, re-exported by `landing-mocks.tsx` for marketing call sites —
  an app component must never import from a marketing file.
- **White is the list material, and the trip page has none of it.** A
  ruled column of *index* rows (which list, which household) sits directly
  on the paper; `bg-surface` is reserved for the item rows of an actual
  list. The rejected alternative — keeping the index in white fields —
  re-created the panel stack in a lighter costume (screenshot 05 in
  `.pr-assets/wpt-app-kit-slice5-trip-composition/`).
- **A row on paper needs its drill-in mark back.** Losing the card lost
  some of what said "this goes somewhere" — a documented failure on this
  exact screen (see the sole-list note below). `ListRow` carries the
  codebase's own `&rsaquo;` in `text-faint`, `aria-hidden`, as People's
  member rows and the join card already do. Two related paper fixes: the
  list meter's *track* is `bg-hairline-strong` (plain `hairline` measures
  1.13:1 against the ground; the meter's fill, hue and geometry are
  untouched), and `OtherHouseholdRow`'s "view" chip is an outline rather
  than a 60%-opacity fill that vanished off-white.
- **Air is uneven between movements and even within a group.** `AIR`
  (`(tabs)/page.tsx`) names three steps — tight/section/movement — applied
  by role; the page wrapper uses `[&>*:first-child]:mt-0` so each block can
  declare its own air without knowing whether it happens to be first on a
  given trip's state. Never put a flex `gap` on that wrapper: it adds to
  every margin and quietly makes the rhythm uniform again, which is the
  exact failure §5.5 names. Rows inside one column stay evenly spaced —
  unevenness is a rule about movements, never about rows.
- **Row text aligns with its caption.** Containers carry `-mx-3` and rows
  `px-3`, so the bleed (and therefore every rule) lines up while the text
  sits flush left; the old `px-4` was the removed card's inner padding and
  read as an unexplained indent.

**Slice 6 applies slice 5's pattern to the People, Meals, Asks and Mine tabs'
own content** (their shared header — sample slug, invite widget, intro
aside — already moved in slice 5, since all four tabs render through the
same `(tabs)/layout.tsx`). Every boxed panel and hand-rolled `h2`+hairline
caption on these four pages now goes through the shared `SectionHeader`,
with one exception: the Mine tab's per-list heading keeps its own hand-
rolled `h2` because it embeds a `Link` to the list plus a household-name
suffix, which `SectionHeader`'s plain-string `title` can't carry — it's
still visually identical (same stencil caption + hairline), just not the
literal shared component. Household/roster columns (People), day/slot
columns (Meals) and the sorted-asks column all flattened from
`rounded-xl border bg-surface` boxes into `-mx-3 border-b border-hairline`
ruled columns on the paper, same shape as the trip page's list index.
**MineRow/ChargeableRow's own containers were still the pre-Kit-List boxed
card** (`overflow-hidden rounded-xl border border-hairline bg-surface`) —
report §8's slice-3 row never actually shipped as its own PR, and the
"MineRow/ChargeableRow containers" it named turned out to mean the row
components' internal styling, not the Mine tab's wrapping `<div>`/`<ul>`.
Those now use the same "ruled, still-white" field GroupSections already
established (`border-t-2 border-t-ink border-b border-b-hairline-strong
bg-surface`, no side border, no radius) — MineRow/ChargeableRow pack real
items, so unlike the index columns above they keep the white "list
material" background, just in the field shape rather than the old card
shape. **Deliberately left as a card, not flattened to a ruled row:**
individual `AskCard`s (the open want/spare posts on the Asks tab) — they
carry a form, a note and an embeddable conversation thread, structurally
closer to a rich object than the simple text/meter rows slice 5's pattern
was proven on, so recomposing their shape was judged out of this pass's
scope; the "Sorted" list beneath them (plain one-line facts) did flatten
to a ruled column, since that's the same shape as a wrap-up return row.

**Slice 7 applies the same composition to the long tail of standalone
screens** — Gear, Account, error/global-error/not-found, `/debrief/[token]`
and `/lists/[slug]` — each independent of trip context, so each got the
idiom applied individually rather than through a shared layout. Gear's two
shelves (your own gear, your crew's) and `/lists/[slug]`'s item preview all
moved from a stack of individually-`rounded-lg`-bordered rows to the same
`border-t-2 border-t-ink border-b border-b-hairline-strong bg-surface`
"ruled, still-white" field GroupSections/MineRow established — the
category/person captions inside are the same `stencil px-4 pb-1.5
text-faint` sub-header, no filled band. Account's three settings sections
now open with `SectionHeader` instead of a hand-rolled
`text-[15px] font-semibold` + `border-t border-hairline pt-5` — the
`KpiTile`/`GhostTile` stat tiles and the dashboard's own `SampleCard` were
left alone (same precedent: a stat tile or a dashed accent card keeps its
radius, not swept up in "boxed panel → ruled section"). The three error
boundaries (`error.tsx`, `not-found.tsx`, `global-error.tsx`) and the two
capability-URL cards (`/debrief/[token]`'s `Shell`, `/lists/[slug]`'s outer
wrapper) all had the same one shape — a centered `rounded-2xl border
bg-canvas p-6` card under the mark — flattened to a plain `border-t
border-hairline-strong pt-6`, matching how `JoinShell` already replaced a
boxed card with a rule for the public join screens; their primary filled
CTAs (`rounded-xl` → `rounded-full`) and secondary bordered ones
(`rounded-xl` → `rounded-lg`) were brought in line with the pill/lg control
convention slice 2 established, since these buttons were outside that
pass's enumerated 33 sites. **`global-error.tsx` was missing the `kit-app`
class on its own `<body>`** — found while touching it: it renders its own
`<html>`/`<body>` (the boundary of last resort, see its own header comment)
rather than inheriting the root layout's, so its `bg-canvas`/`border-hairline`
tokens were silently resolving to pre-Kit-List values; added alongside the
composition fix. `/join` and `/join/[token]` (already migrated in PR #115)
needed only a one-line fix — `JoinIdentity.tsx`'s member-picker subgroup-name
span was still `text-muted` (an app token) rather than `text-quiet` (the
marketing token every sibling span in that file uses). `/ops` was deferred
out of slice 7 for want of founder access and **has since had its own
composition pass** — see `ops-mission-control.md` for how to see it
locally, and what stayed a tile.
