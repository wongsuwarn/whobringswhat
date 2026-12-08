-- Phase 3 of the live-sync rollout (wpt-live-sync-design/report.md §2.5,
-- decisions/realtime-mechanism.md): the captain picked Broadcast-from-
-- database over Postgres Changes specifically because Postgres Changes
-- leaks the existence/timing of a DELETE on a personal list to every trip
-- member, with no configuration fix (report §2.2-2.4, migration 0070's
-- privacy invariant). Broadcast's authorization is a single new surface —
-- an RLS policy on realtime.messages — and it deserves the same scrutiny
-- 0070 gave the read policies, since every topic name it admits becomes an
-- API (report §6 item 2).
--
-- Topic scheme mirrors the existing read model exactly:
--   trip:<trip_id>      -- whole-group and subgroup lists (readable trip-wide)
--   member:<trip_member_id>  -- a personal list, per list_owner_visible()
--
-- A list is never both: lists_scope_is_exclusive (0070) already guarantees
-- owner_member_id and subgroup_id can't both be set, and list_broadcast_topic
-- below picks member:<owner_member_id> whenever owner_member_id is set, trip:
-- otherwise -- so a personal list's mutations are never sent to trip:<id>,
-- which is the one mistake that would recreate the exact leak Broadcast was
-- chosen to avoid.

create function public.list_broadcast_topic(p_list_id uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select case
    when owner_member_id is not null then 'member:' || owner_member_id::text
    else 'trip:' || trip_id::text
  end
  from lists where id = p_list_id;
$$;

comment on function public.list_broadcast_topic(uuid) is
  'The realtime.send topic a mutation on this list must broadcast to -- '
  'member:<owner_member_id> for a personal list, trip:<trip_id> otherwise. '
  'Mirrors list_owner_visible()''s read scoping so a broadcast never reaches '
  'a wider audience than a SELECT already would.';

-- Only security definer RPCs call realtime.send (they bypass RLS by
-- construction, same as every other write path in this schema), so this is
-- a read-only grant: the whole authorization surface is "can a given
-- authenticated user SUBSCRIBE to (i.e. SELECT on) this topic".
--
-- can_read_broadcast_topic is plpgsql, not sql, because it has to survive a
-- malformed topic (e.g. a client-crafted 'trip:not-a-uuid') without erroring
-- the policy check -- an invalid uuid cast must read as "deny", not as a
-- policy-evaluation exception surfaced to the subscriber.
create function public.can_read_broadcast_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_kind text := split_part(p_topic, ':', 1);
  v_id_text text := split_part(p_topic, ':', 2);
  v_id uuid;
begin
  if v_id_text is null or v_id_text = '' then
    return false;
  end if;

  begin
    v_id := v_id_text::uuid;
  exception when invalid_text_representation then
    return false;
  end;

  if v_kind = 'trip' then
    return public.is_trip_member(v_id);
  elsif v_kind = 'member' then
    return exists (
      select 1 from public.trip_members tm
      where tm.id = v_id and tm.user_id = auth.uid()
    );
  else
    return false;
  end if;
end;
$$;

grant execute on function public.list_broadcast_topic(uuid) to authenticated;
grant execute on function public.can_read_broadcast_topic(text) to authenticated;

-- realtime.messages already has RLS on with zero policies (report §1.2) --
-- deny-by-default is the starting point. Deliberately no `for insert` policy:
-- realtime.send is only ever called from inside a security definer RPC,
-- which bypasses RLS entirely, so there is nothing for a direct client
-- INSERT to legitimately do here.
create policy "trip members can read their scoped broadcast topics"
on realtime.messages
for select
to authenticated
using ( public.can_read_broadcast_topic(realtime.topic()) );
