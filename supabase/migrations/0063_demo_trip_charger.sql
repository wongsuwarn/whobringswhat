-- Replace the "Bluetooth speaker, Callum has a spare" offer in the two-
-- household camping trip's group kit with a portable charger. A spare
-- speaker isn't something most people actually want to borrow from someone
-- else on a trip — a phone charger is. Full re-paste of create_demo_trip()
-- (from 0062) with only that one item changed; create_demo_event() is
-- untouched, since its own "Bluetooth speaker" is a different, already-fine
-- scenario (your own speaker that needs charging, not someone else's spare).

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
  v_group uuid; v_ours uuid; v_theirs uuid; v_shop uuid;
  v_hh_you uuid; v_hh_them uuid;
  v_item uuid;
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

  insert into dietary_tags (trip_member_id, tag) values (v_sophie, 'vegetarian');

  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Group kit', 'packing', 0) returning id into v_group;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Our packing', 'packing', 1, v_hh_you) returning id into v_ours;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Sophie & Callum''s kit', 'packing', 2, v_hh_them) returning id into v_theirs;
  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Food shopping', 'shopping', 3) returning id into v_shop;

  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_nadia, 'assigned');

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

  return v_trip;
end;
$$;

grant execute on function public.create_demo_trip() to authenticated;

-- Backfill: rename this item on any already-created demo trips. Scoped to
-- kind = 'trip' so the demo event's own (differently-scenario'd) Bluetooth
-- speaker item is never touched.
update items i
set name = 'Portable charger', category = 'Camp'
from lists l
join trips t on t.id = l.trip_id
where l.id = i.list_id and t.is_demo and t.kind = 'trip'
  and i.name = 'Bluetooth speaker';
