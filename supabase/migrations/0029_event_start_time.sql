-- A time of day for events.
--
-- A picnic is "Sunday at 1", not just "Sunday". Trips rarely have a start time
-- that matters (you arrive at a cottage whenever), so this is nullable and only
-- the event form offers it. It is deliberately NOT wired into tripPhase: a 1pm
-- picnic is honestly "happening now" for the whole day, and day-granular phase
-- stays simple and true. It only ever renders alongside the date.
--
-- Stored as a bare `time` (no date, no zone) — a civil wall-clock time in the
-- viewer's day, matching how the date columns are civil dates (see 0001/dates.ts).

alter table trips add column start_time time;

-- create_trip_with_owner and update_trip gain p_start_time. Their signatures
-- were last set in 0028 (the 9-arg forms with p_kind) — drop those exactly,
-- then recreate with p_start_time appended. clone_trip is left as-is: the clone
-- form collects no time, so a cloned event simply starts timeless until edited.

drop function if exists public.create_trip_with_owner(text, text, date, date, text, text, text, boolean, text);

create function public.create_trip_with_owner(
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_display_name text,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false,
  p_kind text default 'trip',
  p_start_time time default null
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
    name_is_auto, kind, start_time
  )
  values (
    p_name, p_type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    nullif(trim(coalesce(p_location, '')), ''),
    coalesce(p_name_is_auto, false),
    v_kind,
    p_start_time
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

grant execute on function public.create_trip_with_owner(text, text, date, date, text, text, text, boolean, text, time) to authenticated;

drop function if exists public.update_trip(uuid, text, text, date, date, text, text, boolean, text);

create function public.update_trip(
  p_trip_id uuid,
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false,
  p_kind text default 'trip',
  p_start_time time default null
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
      kind = case when p_kind = 'event' then 'event' else 'trip' end,
      start_time = p_start_time
  where id = p_trip_id
  returning * into v_trip;

  return v_trip;
end;
$$;

grant execute on function public.update_trip(uuid, text, text, date, date, text, text, boolean, text, time) to authenticated;
