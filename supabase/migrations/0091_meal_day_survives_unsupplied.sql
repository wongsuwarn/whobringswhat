-- update_meal (0040) wrote `day = p_day` unconditionally, unlike every other
-- "leave untouched if not supplied" field in the same statement (`name` uses
-- coalesce(nullif(trim(p_name), ''), name)). The meal-edit form never renders
-- a day input at all in dishView (single-day events) or whenever singleDay is
-- true, so updateMealAction always calls the RPC with p_day = null in those
-- cases — every save on those forms silently nulled out the meal's day.
-- Mirror the same coalesce shape: a null p_day means "not supplied", so keep
-- the existing day.

create or replace function public.update_meal(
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
      day = coalesce(p_day, day),
      slot = nullif(p_slot, '')::meal_slot,
      assigned_to = p_assigned_to,
      notes = nullif(trim(coalesce(p_notes, '')), ''),
      venue_postcode = upper(nullif(trim(coalesce(p_venue_postcode, '')), ''))
  where id = p_meal_id
  returning * into v_meal;

  return v_meal;
end;
$$;
