-- clone_trip on a dinner keeps the dinner and its menu, and clears the date.
-- Contributions are copied as proposals: course, serves, tags, contains and
-- arrival come across, and no claim is created. Attendance, roles and
-- personal needs do not. A camping clone takes the same path it did in 0115.
-- The signature is unchanged, so main's named-parameter call still resolves.

create or replace function public.clone_trip(
  p_trip_id uuid,
  p_name text,
  p_start_date date default null,
  p_end_date date default null,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_src trips;
  v_trip trips;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name is required'; end if;

  select * into v_src from trips where id = p_trip_id;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto, kind, postcode
  )
  values (
    trim(p_name), v_src.type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    coalesce(nullif(trim(coalesce(p_location, '')), ''), v_src.location),
    coalesce(p_name_is_auto, false),
    v_src.kind,
    v_src.postcode
  )
  returning * into v_trip;

  if v_src.is_dinner then
    update trips set
      is_dinner = true,
      idea = v_src.idea,
      venue = v_src.venue,
      venue_notes = v_src.venue_notes,
      oven_count = v_src.oven_count,
      max_headcount = v_src.max_headcount,
      start_date = null,
      end_date = null,
      start_time = null
    where id = v_trip.id
    returning * into v_trip;
  end if;

  -- A second clone in the same transaction would otherwise trip over the
  -- temp maps. They are transaction-scoped; dropping them here does not
  -- change what one clone writes.
  drop table if exists _sg_map;
  drop table if exists _member_map;
  drop table if exists _list_map;
  drop table if exists _item_map;

  create temporary table _sg_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _sg_map (old_id, new_id)
  select id, gen_random_uuid() from trip_subgroups where trip_id = p_trip_id;

  insert into trip_subgroups (id, trip_id, name)
  select m.new_id, v_trip.id, sg.name
  from trip_subgroups sg join _sg_map m on m.old_id = sg.id
  where sg.trip_id = p_trip_id;

  create temporary table _member_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _member_map (old_id, new_id)
  select id, gen_random_uuid() from trip_members where trip_id = p_trip_id;

  -- Attendance, extras and keep_dietary_needs are omitted on purpose, for
  -- dinners and camping alike: those columns default null/0/false, which is
  -- what a dinner clone wants, and camping never stored them.
  insert into trip_members (
    id, trip_id, subgroup_id, user_id, display_name, role, is_dependent,
    person_key, avatar_color, anonymize_name
  )
  select mm.new_id,
         v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end,
         tm.is_dependent,
         tm.person_key,
         tm.avatar_color,
         tm.anonymize_name
  from trip_members tm join _member_map mm on mm.old_id = tm.id
  where tm.trip_id = p_trip_id;

  create temporary table _list_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _list_map (old_id, new_id)
  select id, gen_random_uuid() from lists where trip_id = p_trip_id;

  insert into lists (id, trip_id, name, kind, sort_order, subgroup_id, owner_member_id, forked_from_template_id)
  select m.new_id, v_trip.id, l.name, l.kind, l.sort_order,
         (select new_id from _sg_map where old_id = l.subgroup_id),
         (select new_id from _member_map where old_id = l.owner_member_id),
         l.forked_from_template_id
  from lists l join _list_map m on m.old_id = l.id
  where l.trip_id = p_trip_id;

  create temporary table _item_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _item_map (old_id, new_id)
  select i.id, gen_random_uuid()
  from items i join _list_map m on m.old_id = i.list_id;

  if v_src.is_dinner then
    -- Insert, rather than update, so the dinner edit guard never sees a
    -- content change. No claims: each row is a proposal.
    insert into items (
      id, list_id, name, category, quantity_needed, notes, status, charge_state,
      pack_last, sort_order, for_member_id, is_gear, created_by,
      course, dietary_tags, contains_text, arrival_state
    )
    select im.new_id, m.new_id, i.name, i.category, i.quantity_needed, i.notes,
           'unclaimed',
           case when i.charge_state is not null then 'needs_charge'::charge_state end,
           i.pack_last,
           i.sort_order,
           (select new_id from _member_map where old_id = i.for_member_id),
           i.is_gear,
           (
             select mm.new_id from _member_map mm
             join trip_members tm on tm.id = mm.old_id
             where tm.trip_id = p_trip_id and tm.user_id = v_uid
           ),
           i.course, i.dietary_tags, i.contains_text, i.arrival_state
    from items i
    join _list_map m on m.old_id = i.list_id
    join _item_map im on im.old_id = i.id;
  else
    insert into items (
      id, list_id, name, category, quantity_needed, notes, status, charge_state,
      pack_last, sort_order, for_member_id, is_gear
    )
    select im.new_id, m.new_id, i.name, i.category, i.quantity_needed, i.notes,
           'unclaimed',
           case when i.charge_state is not null then 'needs_charge'::charge_state end,
           i.pack_last,
           i.sort_order,
           (select new_id from _member_map where old_id = i.for_member_id),
           i.is_gear
    from items i
    join _list_map m on m.old_id = i.list_id
    join _item_map im on im.old_id = i.id;

    insert into item_claims (item_id, trip_member_id, quantity_claimed, kind, provisional)
    select im.new_id, mm.new_id, c.quantity_claimed, 'assigned', true
    from item_claims c
    join _item_map im on im.old_id = c.item_id
    join _member_map mm on mm.old_id = c.trip_member_id
    where c.kind = 'assigned';

    update items i
    set status = 'claimed'
    from item_claims c
    where c.item_id = i.id and c.provisional = true and i.status = 'unclaimed';
  end if;

  insert into next_time_notes (trip_id, note)
  select v_trip.id, note from next_time_notes
  where trip_id = p_trip_id and done = false;

  return v_trip;
end;
$$;
