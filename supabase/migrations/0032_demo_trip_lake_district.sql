-- Move the sample trip from Loch Lomond to the Lake District.
--
-- Same two-household camping scenario in every other respect — Loch Lomond was
-- judged too niche an example for the average user; the Lake District is the
-- mainstream equivalent. Only the trip's name and location change; all items,
-- claims, meals, households and people are untouched. Same signature, so
-- create-or-replace replaces cleanly.

create or replace function public.create_demo_trip()
returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip trips;
  v_you uuid; v_sophie uuid; v_nadia uuid; v_callum uuid; v_alfie uuid;
  v_hh_you uuid; v_hh_them uuid;
  v_group uuid; v_ours uuid; v_theirs uuid; v_shop uuid;
  v_item uuid;
  v_start date := current_date + 21;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_trip from trips t
  where t.is_demo
    and exists (select 1 from trip_members m where m.trip_id = t.id and m.user_id = v_uid)
  limit 1;
  if found then return v_trip; end if;

  insert into trips (name, type, location, start_date, end_date, date_precision,
                     created_by, is_demo)
  values ('Lake District camping', 'camping', 'Lake District',
          v_start, v_start + 3, 'day', v_uid, true)
  returning * into v_trip;

  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'You & Priya')
    returning id into v_hh_you;
  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'Sam & Marcus')
    returning id into v_hh_them;

  insert into trip_members (trip_id, subgroup_id, user_id, display_name, role)
    values (v_trip.id, v_hh_you, v_uid, 'You', 'owner') returning id into v_you;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_you, 'Priya') returning id into v_sophie;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_them, 'Sam') returning id into v_nadia;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_them, 'Marcus') returning id into v_callum;
  insert into trip_members (trip_id, subgroup_id, display_name, is_dependent)
    values (v_trip.id, v_hh_you, 'Theo', true) returning id into v_alfie;

  insert into dietary_tags (trip_member_id, tag) values (v_nadia, 'vegetarian');

  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Group kit', 'packing', 0) returning id into v_group;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Our packing', 'packing', 1, v_hh_you) returning id into v_ours;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Sam & Marcus''s kit', 'packing', 2, v_hh_them) returning id into v_theirs;
  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Food shopping', 'shopping', 3) returning id into v_shop;

  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_sophie, 'assigned');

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
    values (v_item, v_nadia, 1, 'assigned'), (v_item, v_you, 1, 'assigned');

  insert into items (list_id, name, category, sort_order)
    values (v_group, 'Bluetooth speaker', 'Fun', 6) returning id into v_item;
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
    values (v_ours, 'Theo''s nappies', 'Kids', 'packed', v_alfie, 3)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, sort_order)
    values (v_ours, 'Duvet and pillows', 'Sleeping', 'packed', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_sophie, 'assigned');

  insert into items (list_id, name, category, status, sort_order) values
    (v_theirs, 'Their tent', 'Camp', 'packed', 1),
    (v_theirs, 'Sam''s walking boots', 'Clothing', 'unclaimed', 2);

  insert into items (list_id, name, category, status, sort_order) values
    (v_shop, 'Marshmallows', 'Food', 'need_to_buy', 1),
    (v_shop, 'Gas canister', 'Camp', 'need_to_buy', 2),
    (v_shop, 'Milk', 'Food', 'packed', 3);

  insert into meals (trip_id, day, slot, name, assigned_to, notes) values
    (v_trip.id, v_start + 1, 'dinner', 'Campfire chilli', v_nadia,
     'Veggie batch for Sam'),
    (v_trip.id, v_start + 2, 'dinner', 'Barbecue', null, null);

  insert into next_time_notes (trip_id, note)
    values (v_trip.id, 'Two lighters isn''t enough — bring four');

  return v_trip;
end;
$$;

grant execute on function public.create_demo_trip() to authenticated;

-- Rename any sample already created, without clobbering one the owner renamed.
update trips set location = 'Lake District'
  where is_demo and location = 'Loch Lomond';
update trips set name = 'Lake District camping'
  where is_demo and name = 'Loch Lomond camping';
