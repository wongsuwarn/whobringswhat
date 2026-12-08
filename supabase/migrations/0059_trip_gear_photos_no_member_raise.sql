-- get_trip_gear_photos raised on a non-member caller, which made
-- getTripBundle's Promise.all reject for any nonexistent/deleted trip id
-- (is_trip_member is false for a trip that doesn't exist), so the page
-- never reached its `trip: null` -> notFound() fallback and instead hit
-- the generic error boundary. Every other read in that same Promise.all
-- degrades to an empty result via RLS instead of throwing; this brings
-- get_trip_gear_photos in line with that pattern. Only a read path, so
-- this is not a permission relaxation on any write.
create or replace function public.get_trip_gear_photos(p_trip_id uuid)
returns table (
  trip_member_id uuid,
  name_key text,
  photo_path text,
  photo_url text
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then return; end if;

  return query
  select tm.id, pg.name_key, pg.photo_path, pg.photo_url
  from trip_members tm
  join person_gear pg on pg.person_key = tm.person_key
  where tm.trip_id = p_trip_id
    and (pg.photo_path is not null or pg.photo_url is not null);
end;
$$;
