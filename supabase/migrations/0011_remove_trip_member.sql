-- Members could be added but never removed. Any trip member can remove
-- another (or leave, by removing themselves) — the same trust level as
-- adding someone. The owner can't be removed this way; deleting the trip
-- is the only way to unwind an owner, since there's no ownership transfer
-- yet.
--
-- Removing a member cascades their item_claims and dietary_tags (see
-- 0001_init.sql), and nulls their meals.assigned_to / items.created_by —
-- so their claimed items reopen as gaps and any meal they were cooking
-- reopens as "who's cooking?" rather than leaving orphaned references.

create or replace function public.remove_trip_member(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_role trip_member_role;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select trip_id, role into v_trip_id, v_role
  from trip_members where id = p_member_id;
  if v_trip_id is null then raise exception 'member not found'; end if;
  if not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;
  if v_role = 'owner' then
    raise exception 'the trip owner can''t be removed — delete the trip instead';
  end if;

  delete from trip_members where id = p_member_id;
end;
$$;

grant execute on function public.remove_trip_member(uuid) to authenticated;
