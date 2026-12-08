-- Trips were create-only: name, type and dates could never be changed after
-- the fact — which matters now that dates drive the "leaves in 4 days" and
-- night-before behaviour. Any member can edit; trips are shared property.

create or replace function public.update_trip(
  p_trip_id uuid,
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date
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
      end_date = p_end_date
  where id = p_trip_id
  returning * into v_trip;

  return v_trip;
end;
$$;

grant execute on function public.update_trip(uuid, text, text, date, date) to authenticated;
