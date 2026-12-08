# The sample trip and event

> **Covers:** why samples exist, what `create_demo_trip()`/`create_demo_event()` seed and why, the seeding traps, and where samples appear on the dashboard.
> **Read when:** before editing either demo function or how samples are offered or listed.

An empty account is this app's worst moment: coverage, offers, the charge
pile and households are all invisible until there's data, and progressive
disclosure means a new user's *own* first gathering is deliberately the
quietest possible version. So the empty home offers a sample to poke at — in
fact two, because it can't know whether a visitor came for a trip or an
event, and the two teach different halves.

`create_demo_trip()` (0018/0019, moved to the Lake District in 0032, expanded
to four households in 0064) builds the canonical camping scenario, carrying a
partially covered quantity, an unanswered offer, an unclaimed item, a flat
lantern, two pack-last items, a cookless meal and a next-time note. The two
extra households (Freya & Oliver, Maya & Declan) each get their own sealed
kit list but otherwise don't participate in the specific coverage/offer/ask
numbers called out on the landing page, which stay tied to You & Nadia and
Sophie & Callum. `create_demo_event()` (0033) is its single-day sibling — a
two-household backyard barbecue with the
same beats transposed to one afternoon (a spare gazebo on offer, "need 6
chairs, four covered", the ice and salad in the grab-on-the-way-out pile, a
flat speaker, a cookless pudding). Both also seed the asks board (0037): a
want, a spare thing and a spare seat in the car, all posted by the *other*
household so the sample opens with the badge lit and every answer button
("I've got one", "Yes please") reachable. The trip (Nadia / Sophie / Callum /
Milo, plus Freya & Oliver / Maya & Declan for its two extra households, 0064)
and the event (Farid / Nina / Rohan / Elsie, 0065) deliberately use separate
invented casts — they're two different gatherings, not the same four people
doing two things, so nothing should tie their names together. Both casts were
renamed to a real friends' circle in 0062, then back to clearly fictional
names in 0072 (0062's own choice was reconsidered — a public sample shouldn't
use a real person's name), keeping Milo/Elsie as the dependent-child role in
each and each adult household as a male+female pair, same shape as before.
The event is a
*second* sample, not a replacement: the night-before pile, packing a bag over
nights and per-day meals are exactly the trip-only beats a single day can't
show, which is the whole reason both exist.

They are completely real (`trips.is_demo` only labels them) because a sample
you can't poke at teaches nothing. Each is badged "Sample" on the card,
banners on every tab with a delete link, and sorts below real ones. Built by
an explicit action rather than on render: a page render shouldn't have side
effects, and nobody should find rows they didn't ask for.

The offer doesn't expire with the empty state — a quiet "or see a sample
trip / event" sits beside New for good, because someone whose own first
gathering is solo never meets the group features otherwise. The empty home
shows both as equal peers; the persistent offer is per-kind, each link hiding
only once *its* sample exists (that sample's in the "Samples" disclosure at
the foot of the page). The two demos are idempotent per user per kind for the
same reason — a user can hold one sample trip and one sample event at once,
independently, and re-running either action just reopens the one they have.

`create_demo_trip()`/`create_demo_event()` are rebalanced (0089) to read as
"mostly sorted, one or two open threads" rather than roughly half-open, while
keeping every teaching beat (a gap with partial coverage, an unanswered
offer, a flat/needs-charge item, one plain "needs someone" unclaimed item).
The non-obvious trap when editing either function: **a seeded item with
`status = 'packed'` and no `item_claims` row still reads as an open gap to
the signed-in demo owner.** `items_visible` (0081) masks `packed`→`claimed`
for anyone who isn't the claimant, and `itemHasGap` (`src/lib/items.ts`)
only exempts a literal `'packed'` status — so a claim-less packed item falls
through to the `committed < needed` check with `committed = 0` and reads as
"needs someone" in the app, even though the seed script marked it packed.
Every packed item in the seed data needs an explicit `item_claims` row (any
member, not necessarily "You") to actually resolve as non-gap — matching how
"packing implies claiming" works for real writes through the app.

Nudged further toward packed (0120, decided 2026-08-05): a fresh
demo still measured only 60% (trip) / 50% (event) packed by literal
`status = 'packed'` fraction, which read as more half-open than intended at
a first glance — event prioritised since it read the more open of the two.
Only items with no teaching cost were flipped: an already-fully-claimed,
no-gap item that's also flat/needs-charge (Lantern, Bluetooth speaker) packs
cleanly because the charge badge and `residueStats().needsCharge`
(`src/lib/items.ts`) read off `charge_state` unconditionally, never gated on
`status` the way the `pack_last`/`to_buy` badges are — so "still needs
charging" survives the flip. A partial-coverage item (event's Folding
chairs) can pack too without erasing its gap: `itemHasGap` compares
committed against needed regardless of status, so a packed-but-partial item
still renders the amber gap ring plus its "N more needed" chip (0116) —
packing your own share was never enough to close someone else's. Only ONE of
each demo's two `pack_last` items was flipped (event's Salad, not Ice) —
packing *both* would empty `residueStats().packLast`'s "grab on the way out"
pile outright, since that stat only counts a pack_last item while
`status !== 'packed'`; packing one still leaves that pile non-empty. Left
alone entirely: the other pack_last item, the one true partial-coverage gap
per demo (trip's Spare sleeping bags), the one unanswered offer per demo
(Portable charger / Gazebo), the one plain fully-unclaimed item per demo
(Sophie's walking boots / Tongs & spatula), and the to-buy item per demo
(Marshmallows / Charcoal) — flipping any of those would remove the one
teaching beat it exists to carry. Net: trip 60%→65%, event 50%→68.75%. The
existing pre-0089 demos were explicitly left un-backfilled, same as 0089's
own precedent — this only changes what a *newly created* demo looks like.

**On the dashboard (`src/app/page.tsx`) a sample never appears in the main
flow — not under "Next up", not under "After that", at any number of real
gatherings** (decided 2026-08-05, replacing the old
`SAMPLE_COLLAPSE_THRESHOLD` that let one stand in as a brand-new account's
own "Next up" until they had two of their own). Samples live only in the
`<details>` "Samples (N)" disclosure below "Past" — open by default while
`realGatheringsCount < 2` (decided 2026-08-05: with fewer than two
real gatherings this row is the only place a sample's live coverage actually
shows, so it shouldn't hide behind a tap), collapsed once an account has 2 or
more of its own.
Ordering (`src/lib/dashboard.ts`) still sorts demos last and is untouched —
it simply never sees one now. The load-bearing consequence, and the reason
this isn't a one-line filter: an account holding *only* samples would
otherwise render a main flow with nothing in it, so the branch gate is
`showFirstTimer = realGatheringsCount === 0`, not `summaries.length === 0` —
the same guiding first-timer branch (intro line, the two filled Create
actions, the two teaching sample cards, the invite-code field) serves an
account whose only gatherings are samples. That gate also owns the header's
New trip/New event pair and the standalone invite-code block, which would
otherwise render twice on that page.
