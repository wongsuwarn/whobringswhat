-- Captain decision (2026-08-05): a first-time visitor's fresh demo read more
-- "half-open" than intended — the *newly generated* sample trip lands at 60%
-- packed and the sample event at 50% (both measured as a literal
-- `status = 'packed'` fraction of every item the seed inserts, matching how
-- these two baseline numbers were originally reported). Nudge more items
-- into `packed` so a first glance shows noticeably more solid ticks, event
-- prioritised since it read the more half-open of the two. Full re-paste of
-- both functions (same pattern 0089/0098 already used) — only the specific
-- item inserts named below change; nothing else about either seed moves.
--
-- Deliberately NOT touched, because packing them would erase what they exist
-- to teach:
--   - Spare sleeping bags (trip) / Folding chairs* (event, see below) — a
--     genuine partial coverage gap.
--   - Portable charger (trip) / Gazebo (event) — an unanswered offer; only
--     one per demo, must stay unclaimed-by-a-commitment.
--   - Sophie's walking boots (trip) / Tongs & spatula (event) — the one
--     plain "needs someone" fully-unclaimed item.
--   - Marshmallows (trip) / Charcoal (event) — the still-needs-buying item
--     (`to_buy`).
--   - One of each demo's two `pack_last` items stays unpacked on purpose —
--     `residueStats().packLast` (src/lib/items.ts) only counts a pack_last
--     item while `status !== 'packed'`, so packing *both* would empty the
--     "grab on the way out" pile on Packing Up entirely. Packing the other
--     one is safe: the pile still reads non-empty, just smaller.
--
-- Safe to flip straight to packed with no loss of teaching value:
--   - Lantern (trip) / Bluetooth speaker (event) — both already fully
--     claimed with no gap; `charge_state`'s "needs charging" Bolt badge is
--     rendered unconditionally on `item.charge_state` (ItemRow.tsx:821, not
--     gated on status the way pack_last/to_buy badges are at :800-801), and
--     `residueStats().needsCharge` (src/lib/items.ts) is likewise never
--     filtered by status — so marking either packed keeps the "still needs
--     charging" signal fully intact while turning a muted "settled" dot into
--     a genuine green packed check.
--   - Folding chairs* (event only) — packing a partial commitment doesn't
--     close its gap: `itemHasGap` (src/lib/items.ts) compares committed
--     (4) against needed (6) regardless of status, and `statusMarkStyle`
--     (ItemRow.tsx) renders a packed-but-gapped item as a checkmark inside
--     an amber ring plus the existing "2 more needed" chip (captain decision
--     2026-08-02, F-12/migration 0116) — so this is a genuine demonstration
--     of that combination, not a loss of the coverage-gap beat. Both
--     existing claims (Nina 2 + You 2) already cover "packing implies
--     claiming"; only the item's own `status` column changes.
--
-- Net effect measured against the same `status = 'packed' / count(*)`
-- definition: trip 12/20 (60%) → 13/20 (65%); event 8/16 (50%) →
-- 11/16 (68.75%).
--
-- Only demos created from this point on look like this — the 17 existing
-- pre-0089 demos are untouched (that backfill was explicitly declined for
-- this task too), and nothing here runs against an already-created trip.

create or replace function public.create_demo_trip()
returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip trips;
  v_you uuid; v_nadia uuid; v_sophie uuid; v_callum uuid; v_milo uuid;
  v_freya uuid; v_oliver uuid; v_maya uuid; v_declan uuid;
  v_group uuid; v_ours uuid; v_theirs uuid; v_kit3 uuid; v_kit4 uuid; v_shop uuid;
  v_hh_you uuid; v_hh_them uuid; v_hh3 uuid; v_hh4 uuid;
  v_item uuid;
  v_tent uuid; v_bags uuid; v_ask uuid;
  v_start date := current_date + 21;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_trip from trips t
  where t.is_demo and t.kind = 'trip'
    and exists (select 1 from trip_members m where m.trip_id = t.id and m.user_id = v_uid)
  limit 1;
  if found then return v_trip; end if;

  insert into trips (name, type, location, postcode, start_date, end_date, date_precision,
                     created_by, is_demo)
  values ('Lake District camping', 'camping', 'Lake District', 'LA22 9PZ',
          v_start, v_start + 3, 'day', v_uid, true)
  returning * into v_trip;

  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'You & Nadia')
    returning id into v_hh_you;
  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'Sophie & Callum')
    returning id into v_hh_them;
  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'Freya & Oliver')
    returning id into v_hh3;
  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'Maya & Declan')
    returning id into v_hh4;

  insert into trip_members (trip_id, subgroup_id, user_id, display_name, role)
    values (v_trip.id, v_hh_you, v_uid, 'You', 'owner') returning id into v_you;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_you, 'Nadia') returning id into v_nadia;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_them, 'Sophie') returning id into v_sophie;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_them, 'Callum') returning id into v_callum;
  insert into trip_members (trip_id, subgroup_id, display_name, is_dependent)
    values (v_trip.id, v_hh_you, 'Milo', true) returning id into v_milo;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh3, 'Freya') returning id into v_freya;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh3, 'Oliver') returning id into v_oliver;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh4, 'Maya') returning id into v_maya;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh4, 'Declan') returning id into v_declan;

  insert into dietary_tags (trip_member_id, tag) values (v_sophie, 'vegetarian');

  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Group kit', 'packing', 0) returning id into v_group;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Our packing', 'packing', 1, v_hh_you) returning id into v_ours;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Sophie & Callum''s kit', 'packing', 2, v_hh_them) returning id into v_theirs;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Freya & Oliver''s kit', 'packing', 3, v_hh3) returning id into v_kit3;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Maya & Declan''s kit', 'packing', 4, v_hh4) returning id into v_kit4;
  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Food shopping', 'shopping', 5) returning id into v_shop;

  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_nadia, 'assigned');
  v_tent := v_item;

  -- Already claimed by you, and by now it's actually packed.
  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Camping stove', 'Camp', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- Was a bare unclaimed filler item; give it a claimant and pack it, so the
  -- sample's one deliberately-unclaimed item is Sophie's walking boots below.
  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Mallet', 'Camp', 'packed', 3) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_oliver, 'assigned');

  -- Fully claimed and flat, but now packed too (2026-08-05 rebalance): the
  -- charge badge and residue stat both read straight off `charge_state`
  -- (see the migration header above), so "still needs charging" survives
  -- the packed flip untouched.
  insert into items (list_id, name, category, status, charge_state, sort_order)
    values (v_group, 'Lantern', 'Camp', 'packed', 'needs_charge', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, quantity_needed, notes, status, sort_order)
    values (v_group, 'Spare sleeping bags', 'Sleeping', 3,
            'For whoever forgets theirs', 'claimed', 5) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
    values (v_item, v_sophie, 1, 'assigned'), (v_item, v_you, 1, 'assigned');
  v_bags := v_item;

  insert into items (list_id, name, category, sort_order)
    values (v_group, 'Portable charger', 'Camp', 6) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_callum, 'offer');

  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Projector + screen', 'Fun', 'not_needed', 7);

  -- Your household's things, claimed by you — which is what puts the two
  -- pack_last items into the grab-on-the-way-out pile on Packing up.
  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Toothbrushes', 'Toiletries', 'claimed', true, 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Ice packs from the freezer', 'Kitchen', 'claimed', true, 2)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, for_member_id, sort_order)
    values (v_ours, 'Milo''s nappies', 'Kids', 'packed', v_milo, 3)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, sort_order)
    values (v_ours, 'Duvet and pillows', 'Sleeping', 'packed', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_nadia, 'assigned');

  -- Kept: Sophie's walking boots is now the sample's one plain "unclaimed,
  -- needs someone" item, seen from another household's sealed list.
  --
  -- Every packed item below gets an explicit claim, not just a status —
  -- "packing implies claiming" (see AGENTS.md) is how the real app always
  -- gets here, and items_visible's per-viewer packed/claimed masking (0081)
  -- means a packed item with no claim at all is read back as an unresolved
  -- gap for the signed-in viewer (item_claims has nothing to count as
  -- committed), regardless of its stored status. A bare status flip without
  -- a claim would look "resolved" in this file and still show "needs
  -- someone" in the app.
  insert into items (list_id, name, category, status, sort_order)
    values (v_theirs, 'Their tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_sophie, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_theirs, 'Sophie''s walking boots', 'Clothing', 'unclaimed', 2);

  -- The two new households: visible trip-wide, sealed to everyone but
  -- themselves, same as Sophie & Callum's — a third and fourth household
  -- bringing their own tent is exactly what a bigger group trip looks like.
  -- Both are now fully packed — a bigger trip having two more households
  -- than the pair carrying the sample's open threads shouldn't read as two
  -- more open gaps too.
  insert into items (list_id, name, category, status, sort_order)
    values (v_kit3, 'Their tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_oliver, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_kit3, 'Freya''s head torch', 'Camp', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_freya, 'assigned');

  insert into items (list_id, name, category, status, sort_order)
    values (v_kit4, 'Their tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_declan, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_kit4, 'Maya''s cool box', 'Kitchen', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_maya, 'assigned');

  -- Marshmallows stays flagged to buy (0098: to_buy is now an orthogonal
  -- boolean, not a status value) — a shopping list realistically still has
  -- something left on it; the gas canister and milk are already bought, by
  -- you, same as the pattern above.
  insert into items (list_id, name, category, status, to_buy, sort_order)
    values (v_shop, 'Marshmallows', 'Food', 'unclaimed', true, 1);
  insert into items (list_id, name, category, status, sort_order)
    values (v_shop, 'Gas canister', 'Camp', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_shop, 'Milk', 'Food', 'packed', 3) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- Two cooked nights, then a last-night pub dinner nobody has to cook —
  -- the meal-out alternative (0040), with a real destination for Directions.
  insert into meals (trip_id, day, slot, name, assigned_to, notes, venue_postcode) values
    (v_trip.id, v_start + 1, 'dinner', 'Campfire chilli', v_sophie,
     'Veggie batch for Sophie', null),
    (v_trip.id, v_start + 2, 'dinner', 'Barbecue', null, null, null),
    (v_trip.id, v_start + 3, 'dinner', 'Pub dinner at The Old Forge', null,
     'Last night — nobody''s cooking', 'LA22 9DU');

  insert into next_time_notes (trip_id, note)
    values (v_trip.id, 'Two lighters isn''t enough — bring four');

  -- The asks board: a want, a spare thing, and a spare seat — all from the
  -- other household, so "You" sees the badge and the answer buttons.
  insert into trip_asks (trip_id, posted_by, direction, kind, title, quantity, note) values
    (v_trip.id, v_sophie, 'want', 'thing', 'A spare cool box', null,
     'Ours packed in last trip'),
    (v_trip.id, v_callum, 'spare', 'thing', 'Spare camping chairs', 2,
     'Two folding ones going spare if anyone needs them'),
    (v_trip.id, v_sophie, 'spare', 'capacity', 'Room in our car', null,
     'Two seats — leaving Friday morning');

  -- Talk, anchored to the thing it's about (0066). Timestamps are explicit
  -- because now() is frozen for the whole transaction — without them every
  -- message would share one instant and a thread would have no order.
  --
  -- The last word in each thread belongs to the OTHER household, so a new
  -- user arrives with the badges already lit and something to answer, the
  -- same reason the asks board seeds its asks from Sophie and Callum.
  select id into v_ask from trip_asks
    where trip_id = v_trip.id and title = 'A spare cool box';

  insert into trip_messages (trip_id, author_member_id, body, item_id, ask_id, created_at) values
    -- The question the app exists to keep: asked of the item, answered on it.
    (v_trip.id, v_sophie, 'Is that the six-berth one? There are seven of us this year.',
     v_tent, null, now() - interval '30 hours'),
    (v_trip.id, v_you, 'It is — Nadia''s bringing the big one, so we''re fine.',
     v_tent, null, now() - interval '28 hours'),
    (v_trip.id, v_sophie, 'Perfect, I''ll leave ours at home then.',
     v_tent, null, now() - interval '3 hours'),

    -- Coverage is descriptive, never prescriptive: the app says "need 3, two
    -- covered" and leaves the argument about whether three is right to people.
    (v_trip.id, v_callum, 'Do we actually need three? Nobody touched the third one last year.',
     v_bags, null, now() - interval '5 hours'),

    -- The reply an ask had nowhere to put: you can't answer this with a button.
    (v_trip.id, v_you, 'How big? There''s a small one in our loft.',
     null, v_ask, now() - interval '20 hours'),
    (v_trip.id, v_sophie, 'Small is fine — it''s only for the drinks.',
     null, v_ask, now() - interval '2 hours'),

    -- Anchored to nothing on a list, because it isn't about anything on one.
    (v_trip.id, v_callum, 'What time is everyone setting off on Friday? We''re aiming for about nine.',
     null, null, now() - interval '6 hours');

  return v_trip;
end;
$$;

grant execute on function public.create_demo_trip() to authenticated;

create or replace function public.create_demo_event()
returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event trips;
  v_you uuid; v_farid uuid; v_nina uuid; v_rohan uuid; v_elsie uuid;
  v_hh_you uuid; v_hh_them uuid;
  v_kit uuid; v_ours uuid; v_theirs uuid; v_food uuid;
  v_item uuid;
  v_chairs uuid; v_ask uuid;
  -- A fortnight out — a barbecue gets arranged closer in than a camping trip.
  v_start date := current_date + 14;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- Idempotent per kind: one sample event at a time, independent of any sample
  -- trip the same user may also hold.
  select * into v_event from trips t
  where t.is_demo and t.kind = 'event'
    and exists (select 1 from trip_members m where m.trip_id = t.id and m.user_id = v_uid)
  limit 1;
  if found then return v_event; end if;

  -- Single day, one date, an afternoon start — an event's whole "when".
  insert into trips (name, type, location, postcode, start_date, end_date, date_precision,
                     start_time, kind, created_by, is_demo)
  values ('Backyard barbecue', 'barbecue', 'the back garden', 'SW11 4NJ',
          v_start, v_start, 'day', '13:00', 'event', v_uid, true)
  returning * into v_event;

  insert into trip_subgroups (trip_id, name) values (v_event.id, 'You & Farid')
    returning id into v_hh_you;
  insert into trip_subgroups (trip_id, name) values (v_event.id, 'Nina & Rohan')
    returning id into v_hh_them;

  insert into trip_members (trip_id, subgroup_id, user_id, display_name, role)
    values (v_event.id, v_hh_you, v_uid, 'You', 'owner') returning id into v_you;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_event.id, v_hh_you, 'Farid') returning id into v_farid;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_event.id, v_hh_them, 'Nina') returning id into v_nina;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_event.id, v_hh_them, 'Rohan') returning id into v_rohan;
  insert into trip_members (trip_id, subgroup_id, display_name, is_dependent)
    values (v_event.id, v_hh_you, 'Elsie', true) returning id into v_elsie;

  insert into dietary_tags (trip_member_id, tag) values (v_nina, 'vegetarian');

  insert into lists (trip_id, name, kind, sort_order) values
    (v_event.id, 'Kit for everyone', 'packing', 0) returning id into v_kit;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_event.id, 'Our bit', 'packing', 1, v_hh_you) returning id into v_ours;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_event.id, 'Nina & Rohan''s bit', 'packing', 2, v_hh_them) returning id into v_theirs;
  insert into lists (trip_id, name, kind, sort_order) values
    (v_event.id, 'Food & drink', 'shopping', 3) returning id into v_food;

  -- Kit for everyone: one of each covers the whole garden. This list carries
  -- most of the coordination — a commitment, a gap, a split and an offer.
  insert into items (list_id, name, category, status, sort_order)
    values (v_kit, 'Disposable BBQ', 'BBQ', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_farid, 'assigned');

  -- Nobody's said they'll bring it → "Needs someone" — the sample's one
  -- plain unclaimed item.
  insert into items (list_id, name, category, sort_order)
    values (v_kit, 'Tongs & spatula', 'BBQ', 2);

  -- Need six, four committed → the segmented meter and "2 more needed". Now
  -- packed too (2026-08-05 rebalance) — packing your own share doesn't close
  -- someone else's (migration 0116), so this still shows the amber gap ring
  -- and the "2 more needed" chip; it just also demonstrates that combination
  -- rather than losing the gap teaching moment.
  insert into items (list_id, name, category, quantity_needed, notes, status, sort_order)
    values (v_kit, 'Folding chairs', 'Seating', 6,
            'For everyone who hasn''t got one', 'packed', 3) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
    values (v_item, v_nina, 2, 'assigned'), (v_item, v_you, 2, 'assigned');
  v_chairs := v_item;

  -- Yours, fully claimed with no gap, and flat — now packed too (2026-08-05
  -- rebalance): the charge badge/residue stat read straight off
  -- `charge_state` regardless of `status` (see the migration header above),
  -- so "still needs charging" survives the flip untouched.
  insert into items (list_id, name, category, status, charge_state, sort_order)
    values (v_kit, 'Bluetooth speaker', 'Fun', 'packed', 'needs_charge', 4)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- An offer nobody's answered: dashed, and it doesn't close a gap.
  insert into items (list_id, name, category, notes, sort_order)
    values (v_kit, 'Gazebo', 'Shelter', 'In case it rains', 5) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_rohan, 'offer');

  insert into items (list_id, name, category, status, sort_order)
    values (v_kit, 'Fairy lights', 'Fun', 'not_needed', 6);

  -- Your household's things, claimed by you — the two pack_last items become
  -- the grab-on-the-way-out pile ("grab as you head out", no night before).
  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Ice from the freezer', 'Drinks', 'claimed', true, 1)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- Salad packs ahead of time in a cool bag, unlike the ice — now packed
  -- (2026-08-05 rebalance), leaving Ice above as the pile's one remaining
  -- grab-on-the-way-out item so that pile still reads non-empty.
  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Salad from the fridge', 'Food', 'packed', true, 2)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- A child's things: whose stuff it is (Elsie's) is a different question from
  -- who's bringing it (you) — so it's for_member Elsie, claimed by you.
  insert into items (list_id, name, category, status, for_member_id, sort_order)
    values (v_ours, 'Elsie''s sun cream', 'Kids', 'packed', v_elsie, 3)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, sort_order)
    values (v_ours, 'Picnic blanket', 'Comfort', 'packed', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_farid, 'assigned');

  -- Theirs: visible, sealed. Both are packed — the trip's counterpart kept
  -- its one deliberate "needs someone" gap on Tongs & spatula above, so this
  -- read-only household doesn't need a second one. Each gets an explicit
  -- claim, same reasoning as the trip's rebalance above: a packed item with
  -- no claim at all reads back as an unresolved gap for the signed-in
  -- viewer once items_visible's per-viewer masking (0081) is in play.
  insert into items (list_id, name, category, status, sort_order)
    values (v_theirs, 'Their garden chairs', 'Seating', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_rohan, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_theirs, 'Nina''s coleslaw', 'Food', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_nina, 'assigned');

  -- Charcoal is still flagged to buy (0098) — realistic for a shopping list
  -- this close to the day; buns, halloumi and lemonade are already sorted,
  -- by you, so they read as truly packed rather than a phantom gap.
  insert into items (list_id, name, category, status, sort_order)
    values (v_food, 'Burger buns', 'Food', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_food, 'Halloumi', 'Food', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');
  insert into items (list_id, name, category, status, to_buy, sort_order)
    values (v_food, 'Charcoal', 'BBQ', 'unclaimed', true, 3);
  insert into items (list_id, name, category, status, sort_order)
    values (v_food, 'Lemonade', 'Drinks', 'packed', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- One meal cooked (Nina's, veggie), one with nobody on it yet → "Who's
  -- cooking?". Single day, so meals don't group by date.
  insert into meals (trip_id, day, slot, name, assigned_to, notes) values
    (v_event.id, v_start, 'lunch', 'Burgers & halloumi', v_nina,
     'Halloumi batch — Nina''s veggie'),
    (v_event.id, v_start, null, 'Pudding', null, 'Someone bring something sweet?');

  insert into next_time_notes (trip_id, note)
    values (v_event.id, 'More ice than you think — it always runs out');

  -- The asks board, barbecue-sized: a want, a spare thing, and a spare seat,
  -- all from the other household so "You" meets the badge and the buttons.
  insert into trip_asks (trip_id, posted_by, direction, kind, title, quantity, note) values
    (v_event.id, v_nina, 'want', 'thing', 'A spare cool bag', null,
     'Ours has sprung a leak'),
    (v_event.id, v_rohan, 'spare', 'thing', 'A spare parasol', null,
     'We''ve one going spare if it''s sunny'),
    (v_event.id, v_nina, 'spare', 'capacity', 'Room in our car', null,
     'Two spare seats — leaving about 12');

  -- The same beats as the trip, transposed to one afternoon. See 0066.
  select id into v_ask from trip_asks
    where trip_id = v_event.id and title = 'A spare parasol';

  insert into trip_messages (trip_id, author_member_id, body, item_id, ask_id, created_at) values
    (v_event.id, v_nina, 'Do the garden benches count? That would be four of the six.',
     v_chairs, null, now() - interval '20 hours'),
    (v_event.id, v_you, 'Good shout — I''ll bring both benches out.',
     v_chairs, null, now() - interval '19 hours'),
    (v_event.id, v_nina, 'Brilliant. I''ll still bring two chairs just in case.',
     v_chairs, null, now() - interval '2 hours'),

    (v_event.id, v_you, 'Is it the big one? Our table is quite wide.',
     null, v_ask, now() - interval '5 hours'),
    (v_event.id, v_rohan, 'It''s the big cream one, that''ll cover it.',
     null, v_ask, now() - interval '3 hours'),

    (v_event.id, v_nina, 'It says one o''clock — happy to come earlier and help set up.',
     null, null, now() - interval '7 hours');

  return v_event;
end;
$$;

grant execute on function public.create_demo_event() to authenticated;
