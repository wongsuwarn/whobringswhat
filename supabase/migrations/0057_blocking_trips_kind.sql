-- trips_blocking_account_deletion() needs to say whether each blocking row
-- is a trip or an event, so the account page's deletion-consequences copy
-- can be grammatically correct ("1 trip and 1 event" rather than always
-- "trip"). Changing a function's return columns needs drop + recreate —
-- create or replace only works when the signature is unchanged (see
-- AGENTS.md and how 0028 handled create_trip_with_owner).

drop function if exists public.trips_blocking_account_deletion();

create function public.trips_blocking_account_deletion()
returns table (id uuid, name text, kind text)
language sql
security invoker
set search_path = public
as $$
  select t.id, t.name, t.kind
  from trips t
  join trip_members me
    on me.trip_id = t.id and me.user_id = auth.uid() and me.role = 'owner'
  where exists (
    select 1 from trip_members other
    where other.trip_id = t.id
      and other.user_id is not null
      and other.user_id <> auth.uid()
  )
  order by t.name;
$$;

grant execute on function public.trips_blocking_account_deletion() to authenticated;
