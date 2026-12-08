-- Expand the Lake District camping demo trip from 2 households to 4, so the
-- landing page's "4 households" claim is genuinely true of the sample data
-- it's illustrating, not just a bigger-sounding number. Adds two more
-- sample households (Freya & Oliver, Declan & Maya), each with their
-- own household kit list, alongside the existing You & Nadia / Sophie &
-- Callum pair. Everything else — Group kit items and claims, Our packing,
-- Sophie & Callum's kit, meals, next-time note, and the asks board — is
-- untouched: those illustrate specific coverage/gap/offer numbers that are
-- called out elsewhere on the landing page, so they stay exactly as they
-- were. Food shopping's sort_order moves from 3 to 5 so the two new
-- household lists (3, 4) sit with the other packing lists, ahead of
-- shopping, matching the existing ordering convention.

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
