# Product-truth inventory

Phase 1 of the landing-page rebuild. Everything below was read out of this
repository — routes under `src/app`, RPCs called from `src/lib`, migrations
`0001`–`0099` — not from the old landing page's own feature selection, which
is roughly a year behind the product.

Columns per capability: **what it does · who benefits · the real frustration
it answers · landing prominence · how it could be shown honestly.**

Prominence scale used throughout:

| | meaning |
| --- | --- |
| **Hero** | must be legible in the first ten seconds |
| **Body** | earns a named section or a demonstrated row |
| **Mention** | one line, or a detail inside another section |
| **Off** | true and shipped, but not a consumer pitch |

---

## 1. The spine: a shared list with a name against every item

### Lists, items, categories

*What:* A trip holds lists; a list holds items. Items carry a name, free-text
category (suggested from what the trip already uses — `resolve_category_casing`,
0047, so "Kitchen" and "kitchen" don't fork), optional notes, and a
`quantity_needed`. Sorted alphabetically (`byName()`, `src/lib/data/trips.ts`);
skipped items sink (`sortSkippedLast`). Viewable grouped by category or by
person (`?group=person`, client-side toggle, `GroupViewProvider`).

*Who:* everybody. *Frustration:* the list lives in one person's Notes app and
nobody else can see it. **Prominence: Hero.** *Honest demo:* real `ItemRow`
idioms — a dot, a name, a claimant chip. Already what the page does; keep.

### Claims: "I'll bring it" vs "I've got a spare"

*What:* `item_claims` rows with `kind` = `assigned` | `offer`. **Only
commitments close a coverage gap** (`itemProgress`, `src/lib/items.ts`); an
offer is a question, and `accept_offer` is how the group answers it, folding
the offer into a commitment by the same person. Claims carry quantities —
"need 3, I'll bring 2" is first-class (`set_claim_quantity`).

*Who:* groups. *Frustration:* three people buy ice; nobody buys the mallet.
**Prominence: Hero (commitment) / Body (offer).** *Honest demo:* the dashed
ring is the offer idiom in the real app; solid muted dot is someone else's
settled commitment. **Never** show an offer closing a gap.

### Coverage and partial coverage

*What:* `quantity_needed` vs summed committed quantity. `itemHasGap` is the
single source. A packed or skipped item is never a gap regardless of the
claim maths. The coverage meter is group-only; the *count* ("need 3 pillows")
is a solo fact and always shows.

*Who:* groups. *Frustration:* "do we have three sleeping bags or two??"
**Prominence: Hero.** *Honest demo:* "Need 3 · two covered" with a
three-segment meter, two filled. This is the single most recognisable object
in the product and the strongest thing on the old page.

### The status rail: Needed → Committed → Packed (new since the last redesign)

*What:* One progression, one control (`Rail` in `ItemSheet.tsx`, migration
0098). Stage 2 (Committed) ⟺ a claim exists; stage 3 (Packed) ⟺
`status = 'packed'`. Backward moves are named destructive actions ("I can't
anymore"), never a symmetric toggle. Solo trips collapse to two rungs with no
claim vocabulary. `to_buy` became an orthogonal flag, not a status.

*Who:* everyone. *Frustration:* "claimed" and "packed" used to be the same
tick, so nobody could tell an intention from a fact. **Prominence: Body.**
*Honest demo:* the three-rung rail, plus the honest note that a solo trip only
ever sees two rungs — it doubles as proportionate-complexity evidence.

### Packed status is masked per viewer

*What:* Everyone sees *who* claimed an item; only the claimant sees whether
they've actually packed it (`items_visible` view, 0081/0084). A non-claimant
reading `status = 'packed'` sees `'claimed'`.

*Who:* everyone. *Frustration:* being watched. This is the clearest expression
of "responsibility visible without supervision" in the whole codebase.
**Prominence: Body — as a *trust* proof, not a feature.** *Honest demo:* a
non-claimant's row says **"Covered"**, full stop. Any mock showing a tick and
strikethrough on someone else's item is a lie about what the app renders.
This constrains every mock on the page.

---

## 2. Proportionate complexity

### Solo / group / households

*What:* `isGroupTrip` counts **packers**, not bodies — `is_dependent` members
(a small child) are excluded, so adding a three-year-old doesn't switch on
claim UI he can never use. A solo trip renders no tab bar at all and a solo
trip with one list redirects straight into it. Subgroups (households) are
opt-in; list scope is whole-trip, one subgroup, or one person.

*Who:* everyone, differently. *Frustration:* project-management software for a
weekend away. **Prominence: Body — this is the product's organising rule and
the honest answer to "isn't this overkill for us?"** *Honest demo:* the same
app at two sizes, side by side. The old page does this well; keep the idea,
raise its status.

### Personal lists with real read-privacy

*What:* `owner_member_id` list scope (0070). A personal list is the one thing
**not** readable trip-wide: not the list, not a placeholder, not an item
count; a guessed URL 404s; it's filtered out of the share digest, the export,
the trip-wide gap count and `preview_trip_by_token`. Came from a real
first-time user asking how to keep her medication on a list of her own.

*Who:* anyone with something private on a shared trip. *Frustration:*
"everything I add is visible to eleven people." **Prominence: Body (as part
of the trust story).** *Honest demo:* say it plainly. Do not mock a personal
list's *contents* — the whole point is that nobody sees them.

### Household lists: visible to all, editable by one

*What:* `can_write_list()`. Another household's list is readable trip-wide (so
the group can spot gaps) and never writable.

**Prominence: Mention.** *Copy rule, load-bearing:* "visible to everyone,
editable only by them" — **never** "private". The database doesn't promise
privacy here and the page doesn't get to promise more than the database.

---

## 3. Getting other people in

### The invite link

*What:* `/join/[share_token]` shows an anonymous preview
(`preview_trip_by_token`, granted to `anon`) — you can look before you have an
account — then "which one are you?". Owner-only reset (`rotate_share_token`).
The trip-level invite widget stages down as people actually join
(`inviteBoxStage`): loud card → one-line "N of M still to join" → out of the
header entirely.

*Who:* the organiser and every invitee. *Frustration:* "download the app to
see the list." **Prominence: Hero-adjacent / Body.** *Honest demo:* the URL
itself plus "Copy". The "look before you join" and "the group sees the name
you give, never your email" reassurances are already promised on `/trust`.

### The spoken code (new)

*What:* `/join?code=AB321` — two letters then three digits, because a code read
out across a kitchen is parsed by its shape first (0074/0086). Two-tier
reveal: `preview_by_invite_code` (anon) returns a name and dates and *nothing
about anybody*; `resolve_invite_code` is authenticated and rate-limited.

*Who:* the person who isn't in the group chat — a parent, someone told it over
the phone. *Frustration:* "I can't find the link Nadia sent."
**Prominence: Mention — but non-negotiable.** `/` is the only page someone
would think to try after being told five characters aloud; without the "Been
given a code?" door the code has nowhere to land. This must survive the
rebuild.

### Per-member invite by email (new, 0097/0099)

*What:* Invite one named person by email. Mints a per-member `invite_token`
alongside the trip-wide link; the join page preselects "I'm Nadia". Only the
account that typed the address can read it back; everyone else sees only that
an invite is pending. Discarded on join.

*Who:* organisers of groups where "drop it in the chat" doesn't reach
everybody. **Prominence: Mention.** *Honest demo:* one line, if anywhere. It's
plumbing, not a pitch.

### Accounts

*What:* Password or Google. Email is for signing in — no marketing. A person
can be **on** a trip as just a first name; an account is only needed when they
want to tick things off themselves.

**Prominence: Body (trust).** *Honest demo:* state it. It's the answer to
"do all six of us have to sign up?" — which is the real objection.

---

## 4. The thing that made the product exist: it carries over

### Templates and starter lists

*What:* `owner_user_id is null` = platform-seeded starter (camping, beach,
baby — 0020/0030). Templates carry item order (`template_items.sort_order`).
Applying to a *non-empty* list merges by name rather than duplicating
(`apply_template_to_list`, 0026 — "Tent" tops up the "Tent" you already
typed). Every template is previewable before committing, with merges marked.
Starter lists are offered on the **empty list**, not only at `/lists/new` —
a first-time user never passes `/lists/new`.

*Who:* first-timers and repeat organisers. *Frustration:* a blank page at 11pm.
**Prominence: Body.** *Honest demo:* the picker rows. **No fork counts** —
"used 12×" on a mocked row is invented social proof.

### Web-published templates (`/lists/[slug]`)

*What:* A separate, deliberate step beyond saving and sharing: put a list on
the open web, searchable, no account to view. What goes out is the list —
never who was on it or who brought what (0055).

**Prominence: Off (landing) / Mention.** It's a distribution surface, not a
consumer promise.

### Your gear

*What:* `/gear` — everything you've packed before, across every trip, plus
things you add before you've ever packed them. `suggest_gear_for_trip()`
(0070, filtered 0087) suggests only gear whose *category already appears on
this trip*, so a picnic doesn't get offered a 2-person tent. Photos supported.
An item is yours unless you opt in to sharing it, at which point past
trip-mates can see it.

*Who:* people who own the kit. *Frustration:* retyping the same forty things
every year. **Prominence: Body.** *Copy rule:* the safe words are "yours" /
"your own gear list". `/trust` may say "private unless you mark it shared"
because it says the whole sentence; a landing page shorthand of "private" is
not the same claim.

### Next-time notes, wrap-up, clone

*What:* `next_time_notes` captured mid-trip ("we should have brought a
mallet") — in the moment, when it's true. After `end_date` the trip page leads
with wrap-up: gear that crossed households gets a returned checkbox
(`set_claim_returned`), and gear borrowed from **outside** the trip entirely
(a neighbour) is a plain `borrowed_from` annotation (0088) — which is what
makes wrap-up work on a solo trip too. `clone_trip` starts next time with the
same crew, households and lists, statuses reset, open notes carried forward
and marked done on the source.

*Who:* the annual-trip organiser. *Frustration:* the same lesson forgotten
every year. **Prominence: Body.** This is the founder's originating problem (a
camping spreadsheet kept for years) and the most emotionally distinctive
thing the product does. *Honest demo:* a mid-trip note becoming next year's
list item.

### The debrief card (`/debrief/[token]`)

*What:* A wrap-up recap on its own token — deliberately *not* `share_token`,
so posting a recap publicly can never double as a way to join the trip.
`noindex`.

**Prominence: Off.** Charming, but it's an after-the-fact artefact and it
doesn't help a stranger understand what the product is.

---

## 5. Coordination beyond the list

### The asks board

*What:* "Anyone got a spare sleeping bag?" and "we've got a spare gazebo" —
the sofa conversation that never makes it into the plan, as structured,
resolvable objects rather than messages. Two directions (`want` | `spare`),
two kinds (`thing` | `capacity` — a lift, a seat in the car, room in a tent).
Resolving a *thing* drops a real claimed item onto a whole-group list; capacity
just resolves to "sorted".

*Who:* groups where somebody already owns the thing. *Frustration:* buying a
second gazebo because nobody asked. **Prominence: Body — this is the clearest
altruism surface in the product.** *Honest demo:* a spare finding a taker.

### Meals and dietary notes

*What:* A rota, not a recipe app: a slot, an optional cook, freeform notes.
Ingredients hop straight onto a shopping list (`items.meal_id`) rather than
being retyped. Dietary tags per member. "Cooking for N" counts everyone,
dependants included.

*Who:* whoever's feeding twelve people. *Frustration:* "who's doing Saturday
dinner, and does anyone still not eat fish?" **Prominence: Mention/Body.**
Under-sold on the current page (absent entirely) and a genuine reason a group
would pick this over a checklist app.

### Messages, threaded on the thing

*What:* `trip_messages` anchor on an `item_id` — the argument about the tent
lives on the tent, not in a chat log. Unread state per member.

**Prominence: Mention.** Good detail, weak headline.

### The share digest

*What:* A plain-text summary of what's still open, formatted to be pasted into
the group chat, with deep links per gap. Personal lists are filtered out
(`shareableGaps()`), because a digest is outbound text even for its owner.

*Who:* the organiser who is still, realistically, going to post in the chat.
**Prominence: Mention.** It's an unusually humble feature — the product
admitting the group chat still exists — and it fits the brand voice.

### Charge state and "grab on the way out"

*What:* `charge_state` is a property of an *item*, not a kind of list. Plus
`pack_last` — the cool-bag by the door, the ice packs in the freezer.
Surfaced as one screen for the things you can't pack early.

*Who:* everyone, on departure morning. *Frustration:* arriving with a flat
lantern. **Prominence: Body.** Vivid, specific, and instantly recognisable —
one of the best things on the current page.

---

## 6. How it behaves

### Works with JavaScript off — permanently

*What:* An architectural invariant (captain decision, 2026-07-30), not a
preference. Interactions are `<form action={serverAction}>` plus a redirect;
panels are URL-driven. Client enhancement sits on top of markup that already
works.

**Prominence: Mention.** *Honest demo:* it's an engineering fact most visitors
won't parse. It earns at most a line — but it is *why* the next two are
possible, and it constrains this redesign absolutely.

### Live sync across devices

*What:* Broadcast-from-database (0077/0078) — one channel per topic, RLS-gated
so a personal list's traffic never reaches the trip topic. Optimistic paint,
RPC dispatch, reconcile on the returned row.

*Who:* two people packing in different rooms. **Prominence: Mention.**

### Offline packing ticks

*What:* Pages you've visited are readable with zero signal; the one offline
*write* is the packing-time tick, queued in localStorage and drained through
the normal RPCs on reconnect.

*Who:* someone packing in a cellar, a field, a car park. *Frustration:* the
app being useless at exactly the moment you're using it. **Prominence:
Mention — but a good one.** Concrete and true.

### Vague dates

*What:* `date_precision` is `'day' | 'month' | 'year'`. "Same again next
year?" gets asked the week a trip ends, long before anyone's picked dates;
demanding a start and end at that moment is the difference between a trip that
gets created and one that never does. The span is always stored for real, so
ordering and comparisons keep working; precision only governs rendering.

**Prominence: Mention.** A small feature with an unusually human reason, which
makes it good evidence of care.

### A trip names itself

*What:* `suggestTripName()` turns location + type into "Lake District camping".
Optional on every form; type over it and yours wins. Whether the name is ours
is *recorded* (`name_is_auto`), so an auto name follows the details until
someone takes ownership.

**Prominence: Mention.** "Naming a trip is a small blocker at exactly the wrong
moment" — the reasoning is more charming than the feature.

### Everything else true and shipped

Postcode → Directions link and a real weather strip (postcodes.io +
Open-Meteo, server-side, keyless — they see a postcode and nothing else);
calendar `.ics` feed; per-trip export; real account deletion that *refuses*
rather than destroying a trip other people have joined; sample trip and sample
event, both completely real and pokeable.

**Prominence: Off/Mention** individually. Collectively they are the evidence
for "someone has thought about this unusually carefully", which is the
page's second required emotion — so several should appear as *facts in a
list*, not as sections.

---

## What the current landing page misses

Shipped and consumer-relevant, absent from `Landing.tsx` entirely:

1. **The asks board** — the best altruism demo in the product.
2. **Meals and dietary notes** — a whole coordination surface.
3. **Personal lists** — the strongest privacy proof, and it came from a real
   user asking.
4. **Packed-status masking** — "visible without supervisory" made literal.
5. **The status rail** — the product's central verb, redesigned since.
6. **Offline ticks / live sync** — concrete, unusual, true.
7. **Vague dates** — the reason a next-year trip gets created at all.
8. **Wrap-up and gear returns** — the trip doesn't end at departure.
9. **The spoken code** — present as a link, but as a footnote rather than as
   the second door it actually is.

Present on the page but weak or over-stated: nothing false was found. The
copy's factual discipline is the old page's real achievement and the thing
most worth carrying forward unchanged.

---

## The claims this page may make

Checked, and safe to put in front of a stranger:

- Free. No ads. No tracking. No analytics scripts on any page.
- Look before you join — no account needed to see the trip.
- The group sees the name you give, never your email.
- A person can be on a trip as just a first name.
- Dates can be as vague as "2027".
- Your list, exported, whenever you want it. Delete means delete.
- Household lists: visible to everyone, editable only by them.
- Only the person carrying it can see they've packed it.
- Nothing to install.

Claims that must **not** appear: user counts, testimonials, review scores,
press, app-store badges, template fork counts, "private" said about gear or a
household list without the whole sentence, any state the app can't render.
