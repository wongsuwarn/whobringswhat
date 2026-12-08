-- Trips could be created but never deleted. Owner-only — deleting a shared
-- trip destroys everyone's lists, so membership alone isn't enough.

create or replace function public.delete_trip(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from trip_members
    where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'only the trip owner can delete a trip';
  end if;

  delete from trips where id = p_trip_id;
end;
$$;

grant execute on function public.delete_trip(uuid) to authenticated;
