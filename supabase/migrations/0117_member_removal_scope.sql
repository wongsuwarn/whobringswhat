-- Captain decision (2026-08-02, adversarial UX audit F-10, solo-parent
-- persona): a member could be added to a trip but a mistyped name could
-- never be undone in the narrow sense that mattered — remove_trip_member
-- (0011) already existed, but its permission model was "any trip member can
-- remove any other non-owner member", the same trust level as adding
-- someone. That's broader than the captain actually wants: removal should
-- be self-removal (anyone, for themselves) or owner-initiated removal of
-- someone else — never a peer removing another peer.
--
-- The owner-removal refusal is also relaxed in exactly one case: an owner
-- with no other members on the trip may now remove themselves. There's
-- still no ownership-transfer mechanism (see AGENTS.md's account-deletion
-- section), so this only ever applies to a trip nobody else has joined —
-- otherwise the refusal is unchanged. A solo owner leaving is worded as
-- "abandoning the trip" and, rather than leave a zero-member trip row
-- nobody could ever reach again, deletes the trip outright — the same
-- precedent delete_own_account (0023) already set for a solo-owned trip:
-- it's the owner's own data, gone rather than left behind as debris.
create or replace function public.remove_trip_member(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_target_role trip_member_role;
  v_caller_id uuid;
  v_caller_role trip_member_role;
  v_other_count integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select trip_id, role into v_trip_id, v_target_role
  from trip_members where id = p_member_id;
  if v_trip_id is null then raise exception 'member not found'; end if;

  select id, role into v_caller_id, v_caller_role
  from trip_members where trip_id = v_trip_id and user_id = v_uid;
  if v_caller_id is null then raise exception 'not authorized'; end if;

  if v_caller_id = p_member_id then
    -- Self-removal is always allowed, except an owner leaving a trip other
    -- people have already joined — there's nobody to hand ownership to.
    if v_target_role = 'owner' then
      select count(*) into v_other_count
      from trip_members where trip_id = v_trip_id and id <> p_member_id;
      if v_other_count > 0 then
        raise exception
          'You own this trip and others have already joined it — there''s no way to hand off ownership yet, so leaving isn''t possible while they''re still here.';
      end if;

      delete from trips where id = v_trip_id;
      return;
    end if;
  else
    -- Removing someone else is owner-only, and never targets another owner
    -- (there should only ever be one, but guard defensively).
    if v_caller_role <> 'owner' then
      raise exception 'only the trip owner can remove someone else';
    end if;
    if v_target_role = 'owner' then
      raise exception 'the trip owner can''t be removed — delete the trip instead';
    end if;
  end if;

  delete from trip_members where id = p_member_id;
end;
$$;

-- Read-only preview for the removal confirmation dialog: does the target own
-- a personal list, and how many items would go with it. Needed because a
-- personal list is deliberately invisible trip-wide (0070) — the owner
-- removing someone else's membership can't otherwise see it exists, but the
-- removal is about to delete it (lists.owner_member_id cascades), so this
-- narrowly discloses just the fact and count to whoever is actually
-- authorized to trigger that deletion. Mirrors remove_trip_member's own
-- permission check exactly (self, or the trip owner) so it never discloses
-- more than the removal itself is about to destroy.
create or replace function public.member_removal_preview(p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_caller_id uuid;
  v_caller_role trip_member_role;
  v_list_name text;
  v_item_count integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select trip_id into v_trip_id from trip_members where id = p_member_id;
  if v_trip_id is null then raise exception 'member not found'; end if;

  select id, role into v_caller_id, v_caller_role
  from trip_members where trip_id = v_trip_id and user_id = v_uid;
  if v_caller_id is null then raise exception 'not authorized'; end if;
  if v_caller_id <> p_member_id and v_caller_role <> 'owner' then
    raise exception 'not authorized';
  end if;

  select l.name, count(i.id)
  into v_list_name, v_item_count
  from lists l
  left join items i on i.list_id = l.id
  where l.owner_member_id = p_member_id
  group by l.id, l.name
  limit 1;

  return jsonb_build_object(
    'personal_list_name', v_list_name,
    'personal_list_item_count', coalesce(v_item_count, 0)
  );
end;
$$;

grant execute on function public.member_removal_preview(uuid) to authenticated;
