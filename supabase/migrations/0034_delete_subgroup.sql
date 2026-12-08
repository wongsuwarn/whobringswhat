-- Delete an (empty) household.
--
-- create_subgroup (0003) could make households but nothing could remove one,
-- so an empty household — made by a mistyped "Add household", or emptied by
-- moving everyone out — was permanent. Worse, the People tab filters empty
-- households out of the roster while the trip header still counts them
-- (subgroups.length), so an empty one is invisible *and* uncounted-looking:
-- the header says "3 households" and only two ever render.
--
-- This lets the tab render empty households with a Remove control. Scoped to
-- trip members like create_subgroup, and defensively refuses while the
-- household still has anyone in it — the UI only offers Remove on empty ones,
-- so a non-empty delete would be a bug, not a user choice. RPC-only writes,
-- same as everything else (see AGENTS.md / 0027).
create or replace function public.delete_subgroup(p_subgroup_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select trip_id into v_trip_id from trip_subgroups where id = p_subgroup_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then
    raise exception 'not authorized';
  end if;

  if exists (select 1 from trip_members where subgroup_id = p_subgroup_id) then
    raise exception 'household is not empty';
  end if;

  delete from trip_subgroups where id = p_subgroup_id;
end;
$$;
grant execute on function public.delete_subgroup(uuid) to authenticated;
