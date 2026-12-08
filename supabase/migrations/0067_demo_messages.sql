-- ---------------------------------------------------------------------------
-- Seed the two samples with talk (0066).
--
-- An empty account is this app's worst moment, and a feature the sample
-- doesn't demonstrate may as well not exist: a brand-new user opening the
-- Lake District trip would otherwise meet an empty thread on every item and
-- have no idea what the box is for. So both demos now carry a real exchange
-- — a question answered on the item it was about, an argument about whether
-- three sleeping bags is really three, a clarifying reply on an ask that no
-- button could have answered, and one line about the trip itself.
--
-- Full re-paste of create_demo_trip() (from 0064) and create_demo_event()
-- (from 0065), matching how 0062-0065 amended these functions; nothing else
-- about either is changed. The two casts stay separate, as 0064/0065 set out.
-- ---------------------------------------------------------------------------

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
  v_freya uuid; v_oliver uuid; v_declan uuid; v_maya uuid;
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
  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'Declan & Maya')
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
    values (v_trip.id, v_hh4, 'Declan') returning id into v_declan;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh4, 'Maya') returning id into v_maya;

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
    (v_trip.id, 'Declan & Maya''s kit', 'packing', 4, v_hh4) returning id into v_kit4;
  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Food shopping', 'shopping', 5) returning id into v_shop;

  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_nadia, 'assigned');
  v_tent := v_item;

  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Camping stove', 'Camp', 'claimed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, sort_order)
    values (v_group, 'Mallet', 'Camp', 3);

  insert into items (list_id, name, category, status, charge_state, sort_order)
    values (v_group, 'Lantern', 'Camp', 'claimed', 'needs_charge', 4) returning id into v_item;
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

  insert into items (list_id, name, category, status, sort_order) values
    (v_theirs, 'Their tent', 'Camp', 'packed', 1),
    (v_theirs, 'Sophie''s walking boots', 'Clothing', 'unclaimed', 2);

  -- The two new households: visible trip-wide, sealed to everyone but
  -- themselves, same as Sophie & Callum's — a third and fourth household
  -- bringing their own tent is exactly what a bigger group trip looks like.
  insert into items (list_id, name, category, status, sort_order) values
    (v_kit3, 'Their tent', 'Camp', 'packed', 1),
    (v_kit3, 'Freya''s head torch', 'Camp', 'unclaimed', 2);

  insert into items (list_id, name, category, status, sort_order) values
    (v_kit4, 'Their tent', 'Camp', 'packed', 1),
    (v_kit4, 'Declan''s cool box', 'Kitchen', 'unclaimed', 2);

  insert into items (list_id, name, category, status, sort_order) values
    (v_shop, 'Marshmallows', 'Food', 'need_to_buy', 1),
    (v_shop, 'Gas canister', 'Camp', 'need_to_buy', 2),
    (v_shop, 'Milk', 'Food', 'packed', 3);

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

-- Backfill: add the two new households to any already-created demo trips
-- that don't have them yet, and move their existing Food shopping list to
-- sort_order 5 to match the new ordering.
do $$
declare
  r record;
  v_hh3 uuid; v_hh4 uuid;
  v_freya uuid; v_declan uuid;
  v_kit3 uuid; v_kit4 uuid;
begin
  for r in
    select t.id as trip_id
    from trips t
    where t.is_demo and t.kind = 'trip'
      and not exists (
        select 1 from trip_subgroups s
        where s.trip_id = t.id and s.name = 'Freya & Oliver'
      )
  loop
    insert into trip_subgroups (trip_id, name) values (r.trip_id, 'Freya & Oliver')
      returning id into v_hh3;
    insert into trip_subgroups (trip_id, name) values (r.trip_id, 'Declan & Maya')
      returning id into v_hh4;

    insert into trip_members (trip_id, subgroup_id, display_name)
      values (r.trip_id, v_hh3, 'Freya') returning id into v_freya;
    insert into trip_members (trip_id, subgroup_id, display_name)
      values (r.trip_id, v_hh3, 'Oliver');
    insert into trip_members (trip_id, subgroup_id, display_name)
      values (r.trip_id, v_hh4, 'Declan') returning id into v_declan;
    insert into trip_members (trip_id, subgroup_id, display_name)
      values (r.trip_id, v_hh4, 'Maya');

    insert into lists (trip_id, name, kind, sort_order, subgroup_id)
      values (r.trip_id, 'Freya & Oliver''s kit', 'packing', 3, v_hh3)
      returning id into v_kit3;
    insert into lists (trip_id, name, kind, sort_order, subgroup_id)
      values (r.trip_id, 'Declan & Maya''s kit', 'packing', 4, v_hh4)
      returning id into v_kit4;

    insert into items (list_id, name, category, status, sort_order) values
      (v_kit3, 'Their tent', 'Camp', 'packed', 1),
      (v_kit3, 'Freya''s head torch', 'Camp', 'unclaimed', 2);

    insert into items (list_id, name, category, status, sort_order) values
      (v_kit4, 'Their tent', 'Camp', 'packed', 1),
      (v_kit4, 'Declan''s cool box', 'Kitchen', 'unclaimed', 2);

    update lists set sort_order = 5
    where trip_id = r.trip_id and name = 'Food shopping' and kind = 'shopping';
  end loop;
end $$;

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

  -- Nobody's said they'll bring it → "Needs someone".
  insert into items (list_id, name, category, sort_order)
    values (v_kit, 'Tongs & spatula', 'BBQ', 2);

  -- Need six, four committed → the segmented meter and "2 more needed".
  insert into items (list_id, name, category, quantity_needed, notes, status, sort_order)
    values (v_kit, 'Folding chairs', 'Seating', 6,
            'For everyone who hasn''t got one', 'claimed', 3) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
    values (v_item, v_nina, 2, 'assigned'), (v_item, v_you, 2, 'assigned');
  v_chairs := v_item;

  -- Yours, and flat → the plug-in pile on Packing up (no "tonight" — it's today).
  insert into items (list_id, name, category, status, charge_state, sort_order)
    values (v_kit, 'Bluetooth speaker', 'Fun', 'claimed', 'needs_charge', 4)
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

  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Salad from the fridge', 'Food', 'claimed', true, 2)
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

  -- Theirs: visible, sealed. The dashed read-only surface.
  insert into items (list_id, name, category, status, sort_order) values
    (v_theirs, 'Their garden chairs', 'Seating', 'packed', 1),
    (v_theirs, 'Nina''s coleslaw', 'Food', 'unclaimed', 2);

  insert into items (list_id, name, category, status, sort_order) values
    (v_food, 'Burger buns', 'Food', 'need_to_buy', 1),
    (v_food, 'Halloumi', 'Food', 'need_to_buy', 2),
    (v_food, 'Charcoal', 'BBQ', 'need_to_buy', 3),
    (v_food, 'Lemonade', 'Drinks', 'packed', 4);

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

-- Backfill: rename any already-created demo events from the old shared cast
-- to the event's own. Scoped to kind = 'event' throughout so the camping
-- trip's identically-named members/lists/items are never touched.
update trip_members m
set display_name = case m.display_name
  when 'Nadia' then 'Farid'
  when 'Sophie' then 'Nina'
  when 'Callum' then 'Rohan'
  when 'Milo' then 'Elsie'
  else m.display_name
end
from trips t
where t.id = m.trip_id and t.is_demo and t.kind = 'event'
  and m.display_name in ('Nadia', 'Sophie', 'Callum', 'Milo');

update trip_subgroups s
set name = case s.name
  when 'You & Nadia' then 'You & Farid'
  when 'Sophie & Callum' then 'Nina & Rohan'
  else s.name
end
from trips t
where t.id = s.trip_id and t.is_demo and t.kind = 'event'
  and s.name in ('You & Nadia', 'Sophie & Callum');

update lists l
set name = 'Nina & Rohan''s bit'
from trips t
where t.id = l.trip_id and t.is_demo and t.kind = 'event'
  and l.name = 'Sophie & Callum''s bit';

update items i
set name = case i.name
  when 'Sophie''s coleslaw' then 'Nina''s coleslaw'
  when 'Milo''s sun cream' then 'Elsie''s sun cream'
  else i.name
end
from lists l
join trips t on t.id = l.trip_id
where l.id = i.list_id and t.is_demo and t.kind = 'event'
  and i.name in ('Sophie''s coleslaw', 'Milo''s sun cream');

update meals m
set notes = 'Halloumi batch — Nina''s veggie'
from trips t
where t.id = m.trip_id and t.is_demo and t.kind = 'event'
  and m.notes = 'Halloumi batch — Sophie''s veggie';
