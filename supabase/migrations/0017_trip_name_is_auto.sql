-- Knowing whether the trip's name is ours or theirs.
--
-- The trips list wants to show where a trip went — "HBS girls camping 2026"
-- doesn't tell you it was Embers Knowlton — without printing the location
-- twice on a trip we named "Embers Knowlton camping 2026" ourselves.
--
-- Until now that was decided by asking whether the name contains the location
-- as a substring, which is a guess. It gets "St Ives" vs "St. Ives" wrong, it
-- gets "Loch Lomond" vs "Loch Lomond, Scotland" half-wrong, and it can't tell
-- a name we generated from one the user typed that happens to mention the
-- place. Recording which it is answers the question exactly.
--
-- It also earns a second keep: while the name is still ours, it can follow
-- the details. Change the year from 2027 to 2028, or pin down the location,
-- and the name updates with it — until the user types their own, which is
-- them taking ownership and we stop touching it.

alter table trips add column name_is_auto boolean not null default false;

-- Existing trips were all named by hand, which the default already says.

drop function if exists public.create_trip_with_owner(text, text, date, date, text, text, text);

create function public.create_trip_with_owner(
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_display_name text,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip trips;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto
  )
  values (
    p_name, p_type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    nullif(trim(coalesce(p_location, '')), ''),
    coalesce(p_name_is_auto, false)
  )
  returning * into v_trip;

  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_trip.id, v_uid, p_display_name, 'owner');

  insert into lists (trip_id, name, kind, sort_order)
  values (v_trip.id, 'Packing', 'packing', 0);

  return v_trip;
end;
$$;

grant execute on function public.create_trip_with_owner(text, text, date, date, text, text, text, boolean) to authenticated;

drop function if exists public.update_trip(uuid, text, text, date, date, text, text);

create function public.update_trip(
  p_trip_id uuid,
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip trips;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name is required'; end if;

  update trips
  set name = trim(p_name),
      type = nullif(trim(coalesce(p_type, '')), ''),
      start_date = p_start_date,
      end_date = p_end_date,
      date_precision = coalesce(nullif(p_date_precision, ''), 'day'),
      location = nullif(trim(coalesce(p_location, '')), ''),
      name_is_auto = coalesce(p_name_is_auto, false)
  where id = p_trip_id
  returning * into v_trip;

  return v_trip;
end;
$$;

grant execute on function public.update_trip(uuid, text, text, date, date, text, text, boolean) to authenticated;

drop function if exists public.clone_trip(uuid, text, date, date, text, text);

create function public.clone_trip(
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
    name_is_auto
  )
  values (
    trim(p_name), v_src.type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    coalesce(nullif(trim(coalesce(p_location, '')), ''), v_src.location),
    coalesce(p_name_is_auto, false)
  )
  returning * into v_trip;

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

  insert into trip_members (id, trip_id, subgroup_id, user_id, display_name, role, is_dependent)
  select mm.new_id,
         v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end,
         tm.is_dependent
  from trip_members tm join _member_map mm on mm.old_id = tm.id
  where tm.trip_id = p_trip_id;

  create temporary table _list_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _list_map (old_id, new_id)
  select id, gen_random_uuid() from lists where trip_id = p_trip_id;

  insert into lists (id, trip_id, name, kind, sort_order, subgroup_id, forked_from_template_id)
  select m.new_id, v_trip.id, l.name, l.kind, l.sort_order,
         (select new_id from _sg_map where old_id = l.subgroup_id),
         l.forked_from_template_id
  from lists l join _list_map m on m.old_id = l.id
  where l.trip_id = p_trip_id;

  insert into items (
    list_id, name, category, quantity_needed, notes, status, charge_state,
    pack_last, sort_order, for_member_id
  )
  select m.new_id, i.name, i.category, i.quantity_needed, i.notes,
         'unclaimed',
         case when i.charge_state is not null then 'needs_charge'::charge_state end,
         i.pack_last,
         i.sort_order,
         (select new_id from _member_map where old_id = i.for_member_id)
  from items i join _list_map m on m.old_id = i.list_id;

  insert into next_time_notes (trip_id, note)
  select v_trip.id, note from next_time_notes
  where trip_id = p_trip_id and done = false;

  update next_time_notes set done = true
  where trip_id = p_trip_id and done = false;

  return v_trip;
end;
$$;

grant execute on function public.clone_trip(uuid, text, date, date, text, text, boolean) to authenticated;
