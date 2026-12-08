-- Give the Backyard barbecue event its own cast, distinct from the Lake
-- District camping trip's Nadia/Sophie/Callum/Milo. They're different
-- gatherings, not the same four people doing two things. Full re-paste of
-- create_demo_event() (from 0062) with new names: Nadia→Farid,
-- Sophie→Nina, Callum→Rohan, Milo→Elsie (a fresh placeholder for the
-- dependent, distinct from the trip's Milo for the same reason the trip's
-- own dependent isn't a real friend's name).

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
