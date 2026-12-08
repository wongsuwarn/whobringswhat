-- Events are trips' first-class sibling.
--
-- The app's engine — households, shared-item coverage, "I'll bring it" vs "I've
-- got a spare", a meal rota that feeds a shopping list — was only ever *called*
-- a trip. A single-day picnic across five households needs exactly the same
-- machinery. So `kind` records which sort of gathering a row is, and the UI
-- learns to say "event" where it applies.
--
-- Two things are deliberately kept apart. `kind` ('trip' | 'event') drives
-- vocabulary — "pack" vs "bring", "leaves" vs "starts". Whether a gathering is a
-- single day (start = end, day precision) drives structural collapse — no
-- night-before pile, no meals grouped across days. They are orthogonal: a day
-- hike is a single-day *trip* (collapses, still says "trip"); a weekend festival
-- could one day be a multi-day *event*. So there is no constraint tying `kind`
-- to the date shape — the single-day default for an event lives only in the
-- creation form, never in the schema.
--
-- Why a column rather than deriving event-ness from a one-day span: same reason
-- 0017 recorded name_is_auto instead of guessing from a substring — deriving is
-- a guess, and here a worse one, because editing a date would silently flip the
-- whole vocabulary. Recording which it is answers the question exactly.

alter table trips
  add column kind text not null default 'trip'
  check (kind in ('trip', 'event'));

-- Default 'trip' makes every existing row correct, and nothing reads the column
-- yet — this migration is invisible until the UI starts creating events.

-- create_trip_with_owner: gains p_kind, and the auto first list is named for the
-- kind (a picnic's list shouldn't say "Packing"). The list *kind* stays
-- 'packing' — name and kind are different fields.

drop function if exists public.create_trip_with_owner(text, text, date, date, text, text, text, boolean);

create function public.create_trip_with_owner(
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_display_name text,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false,
  p_kind text default 'trip'
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip trips;
  v_uid uuid := auth.uid();
  v_kind text := case when p_kind = 'event' then 'event' else 'trip' end;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto, kind
  )
  values (
    p_name, p_type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    nullif(trim(coalesce(p_location, '')), ''),
    coalesce(p_name_is_auto, false),
    v_kind
  )
  returning * into v_trip;

  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_trip.id, v_uid, p_display_name, 'owner');

  insert into lists (trip_id, name, kind, sort_order)
  values (
    v_trip.id,
    case when v_kind = 'event' then 'Bring' else 'Packing' end,
    'packing',
    0
  );

  return v_trip;
end;
$$;

grant execute on function public.create_trip_with_owner(text, text, date, date, text, text, text, boolean, text) to authenticated;

-- update_trip: gains p_kind so a miscategorised gathering can be corrected on
-- the edit form.

drop function if exists public.update_trip(uuid, text, text, date, date, text, text, boolean);

create function public.update_trip(
  p_trip_id uuid,
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false,
  p_kind text default 'trip'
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
      name_is_auto = coalesce(p_name_is_auto, false),
      kind = case when p_kind = 'event' then 'event' else 'trip' end
  where id = p_trip_id
  returning * into v_trip;

  return v_trip;
end;
$$;

grant execute on function public.update_trip(uuid, text, text, date, date, text, text, boolean, text) to authenticated;

-- clone_trip: no new parameter (cloning is "do it again" — same kind). Its
-- signature is unchanged, so create-or-replace is correct and leaves no
-- overload. It only needs to carry the source kind into the new row, or a
-- cloned event would default back to 'trip'.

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
    name_is_auto, kind
  )
  values (
    trim(p_name), v_src.type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    coalesce(nullif(trim(coalesce(p_location, '')), ''), v_src.location),
    coalesce(p_name_is_auto, false),
    v_src.kind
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
