-- An optional venue postcode for a meal, so "meal out" (a pub, a restaurant)
-- is a first-class alternative to a group-cooked meal, not a workaround typed
-- into notes. Same shape as trips.postcode (0038): nullable, uppercased and
-- trimmed, unvalidated beyond that, and powers a "Directions" link via the
-- same mapsDirectionsUrl helper. The meal's own `name` field already carries
-- the venue ("Pub lunch at The Crown") — no separate venue-name column.
--
-- assigned_to keeps its existing meaning but widens: for a meal out it reads
-- as "who's booking/organising" rather than "who's cooking", so eating out
-- doesn't need a second meal shape or a new assignment concept.
--
-- add_meal and update_meal gain p_venue_postcode. Their signatures were set in
-- 0003 and 0008 respectively — drop those exactly, then recreate with
-- p_venue_postcode appended.

alter table meals add column venue_postcode text;

drop function if exists public.add_meal(uuid, date, text, text, uuid, text);

create function public.add_meal(
  p_trip_id uuid,
  p_day date,
  p_slot text,
  p_name text,
  p_assigned_to uuid,
  p_notes text,
  p_venue_postcode text default null
) returns meals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meal meals;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  insert into meals (trip_id, day, slot, name, assigned_to, notes, venue_postcode)
  values (
    p_trip_id, p_day, nullif(p_slot, '')::meal_slot, p_name, p_assigned_to,
    nullif(p_notes, ''),
    upper(nullif(trim(coalesce(p_venue_postcode, '')), ''))
  )
  returning * into v_meal;

  return v_meal;
end;
$$;
grant execute on function public.add_meal(uuid, date, text, text, uuid, text, text) to authenticated;

drop function if exists public.update_meal(uuid, text, date, text, uuid, text);

create function public.update_meal(
  p_meal_id uuid,
  p_name text,
  p_day date,
  p_slot text,
  p_assigned_to uuid,
  p_notes text,
  p_venue_postcode text default null
) returns meals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meal meals;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip_id from meals where id = p_meal_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then
    raise exception 'not authorized';
  end if;
  if p_assigned_to is not null and not exists (
    select 1 from trip_members where id = p_assigned_to and trip_id = v_trip_id
  ) then
    raise exception 'cook must be a member of this trip';
  end if;

  update meals
  set name = coalesce(nullif(trim(p_name), ''), name),
      day = p_day,
      slot = nullif(p_slot, '')::meal_slot,
      assigned_to = p_assigned_to,
      notes = nullif(trim(coalesce(p_notes, '')), ''),
      venue_postcode = upper(nullif(trim(coalesce(p_venue_postcode, '')), ''))
  where id = p_meal_id
  returning * into v_meal;

  return v_meal;
end;
$$;

grant execute on function public.update_meal(uuid, text, date, text, uuid, text, text) to authenticated;
