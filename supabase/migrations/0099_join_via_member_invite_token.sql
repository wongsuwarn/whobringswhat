-- Task 2 of wpt-invite-by-email (data/wpt-invite-by-email-scope/report.md,
-- firstmate repo): the write side of the per-member invite token door that
-- 0097 left unbuilt. 0097 added resolve_member_invite_token as a read-only
-- preview, and its own header note said "write: unchanged" on the
-- assumption that the existing join_trip_via_token → join_trip_member_internal
-- path could be reused as-is. Reading the merged code shows that doesn't
-- hold: join_trip_via_token resolves its trip exclusively through
-- trips.share_token, and a member's own invite_token is a different uuid
-- in a different column on a different table — there was no way to actually
-- claim a person by walking their per-member link.
--
-- This adds the missing resolver, mirroring join_trip_via_code's exact
-- shape (0074): its own narrow function, funnelling into the same shared
-- join_trip_member_internal body every join door already uses. p_member_id
-- stays a free parameter (not hard-locked to the token's own row) for the
-- same reason the share-link and code doors leave it free — once someone
-- holds a valid door into a trip, "which one are you?" already lets them
-- claim any unlinked, non-dependent member on it; a person forwarding their
-- own invite link isn't a new capability this token creates.
create function public.join_trip_via_member_token(
  p_token uuid,
  p_member_id uuid default null,
  p_display_name text default null
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select trip_id into v_trip_id from trip_members where invite_token = p_token;
  if v_trip_id is null then raise exception 'invalid invite link'; end if;

  return join_trip_member_internal(v_trip_id, p_member_id, p_display_name);
end;
$$;

grant execute on function public.join_trip_via_member_token(uuid, uuid, text) to authenticated;
