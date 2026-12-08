-- Captain decision (2026-07-31): a dependent (trip_members.is_dependent —
-- a small child with no account of their own, see 0013) can't set their own
-- privacy, but a parent may not want that name shown outside their own
-- household. Only the dependent's own household (same subgroup_id, or the
-- viewer's own row) sees the real name; every other viewer — including the
-- trip owner, if a different household — sees the first initial only. No
-- exceptions.
--
-- Architecturally identical to the packed-status masking this project
-- already ships (items_visible, 0081): RLS can't do column-level masking, so
-- this is a security-definer-backed view swapping the real value for a
-- masked one depending on who's asking, with every app read path going
-- through the view instead of the raw table. `getTripMembers()`
-- (src/lib/data/trips.ts) is the one place trip members are fetched, so
-- fixing it there (plus the one nested `trip_members` embed inside
-- ITEMS_WITH_CLAIMS_SELECT, used for claimant chips) covers every consumer:
-- People tab, item claimant chips, meal cooking assignment, assignment
-- dropdowns, avatar initials.
--
-- ACCEPTED GAP (v1, mirrors 0081's own initial shape before 0084 closed the
-- raw-table-read gap for items): this view is `security_invoker = true`, so
-- it is only as strict as `trip_members`' own grants — `authenticated`
-- still holds ordinary table-level SELECT on `trip_members` (the project's
-- default schema grant), so a direct `.from("trip_members")` read with a
-- real trip member's own token still returns the true `display_name`,
-- bypassing this mask. Closing that needs the same surgery 0084 did for
-- items: two policies reference `trip_members` directly in their own USING
-- clause rather than through a security-definer helper (dietary_tags'
-- select/manage policies, 0001_init.sql:270,275; trip_thread_reads' "view
-- their own read state", 0066_trip_messages.sql:97-104) and
-- `trips_blocking_account_deletion()` (0057) is deliberately
-- `security invoker`, not `security definer` — all three would need
-- rewiring before `revoke select on trip_members from authenticated` is
-- safe, same order of operations 0082/0083/0084 went through for items.
-- Left for a dedicated follow-up rather than bundled in here.

alter table trip_members
  add column anonymize_name boolean not null default false;

-- Real name if the viewer is the target's own household (same subgroup_id —
-- including both null, which is "no households set up on this trip" and
-- must count as one shared household, not a mismatch that hides a kid's
-- name from their own parents on the common no-subgroups trip) or the
-- target row is the viewer's own row; false for anyone else, including a
-- non-member (no matching viewer row at all).
create function public.can_see_real_name(p_target_member_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from trip_members target
    join trip_members viewer
      on viewer.trip_id = target.trip_id and viewer.user_id = auth.uid()
    where target.id = p_target_member_id
      and (
        viewer.id = target.id
        or viewer.subgroup_id is not distinct from target.subgroup_id
      )
  );
$$;

grant execute on function public.can_see_real_name(uuid) to authenticated, anon;

-- Every trip_members column, `display_name` replaced with its masked form.
create view public.trip_members_visible
with (security_invoker = true)
as
select
  tm.id,
  tm.trip_id,
  tm.subgroup_id,
  tm.user_id,
  case
    when tm.is_dependent and tm.anonymize_name and not can_see_real_name(tm.id)
      then left(tm.display_name, 1) || '.'
    else tm.display_name
  end as display_name,
  tm.role,
  tm.is_dependent,
  tm.joined_at,
  tm.person_key,
  tm.avatar_color,
  tm.anonymize_name
from trip_members tm;

grant select on public.trip_members_visible to authenticated, anon;

-- Unlike set_member_dependent (0013, any trip member may flip that one),
-- this is a privacy control, not a roster fact: another household toggling
-- it off would defeat the whole point. Gated by can_see_real_name — the
-- same "own household, or no households on this trip at all" test the read
-- side uses — so only the people who could see the real name anyway can
-- also decide whether to hide it.
create or replace function public.set_member_anonymize_name(
  p_member_id uuid,
  p_anonymize boolean
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member trip_members;
  v_trip_id uuid;
  v_is_dependent boolean;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select trip_id, is_dependent into v_trip_id, v_is_dependent
  from trip_members where id = p_member_id;
  if v_trip_id is null or not can_see_real_name(p_member_id) then
    raise exception 'not authorized';
  end if;
  if not v_is_dependent then
    raise exception 'only a dependent''s name can be anonymized';
  end if;

  update trip_members set anonymize_name = coalesce(p_anonymize, false)
  where id = p_member_id
  returning * into v_member;

  return v_member;
end;
$$;

grant execute on function public.set_member_anonymize_name(uuid, boolean) to authenticated;

-- clone_trip (0070's version) explicitly lists trip_members columns to
-- carry forward — anonymize_name needs the same treatment or a cloned trip
-- silently un-anonymizes every dependent.
create or replace function public.clone_trip(
  p_trip_id uuid,
  p_name text,
  p_start_date date default null,
  p_end_date date default null,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_src trips;
  v_trip trips;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name is required'; end if;

  select * into v_src from trips where id = p_trip_id;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto, kind, postcode
  )
  values (
    trim(p_name), v_src.type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    coalesce(nullif(trim(coalesce(p_location, '')), ''), v_src.location),
    coalesce(p_name_is_auto, false),
    v_src.kind,
    v_src.postcode
  )
  returning * into v_trip;

  create temporary table _sg_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _sg_map (old_id, new_id)
  select id, gen_random_uuid() from trip_subgroups where trip_id = p_trip_id;

  insert into trip_subgroups (id, trip_id, name)
  select m.new_id, v_trip.id, sg.name
  from trip_subgroups sg join _sg_map m on m.old_id = sg.id
  where sg.trip_id = p_trip_id;

  create temporary table _member_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _member_map (old_id, new_id)
  select id, gen_random_uuid() from trip_members where trip_id = p_trip_id;

  insert into trip_members (
    id, trip_id, subgroup_id, user_id, display_name, role, is_dependent,
    person_key, avatar_color, anonymize_name
  )
  select mm.new_id,
         v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end,
         tm.is_dependent,
         tm.person_key,
         tm.avatar_color,
         tm.anonymize_name
  from trip_members tm join _member_map mm on mm.old_id = tm.id
  where tm.trip_id = p_trip_id;

  create temporary table _list_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _list_map (old_id, new_id)
  select id, gen_random_uuid() from lists where trip_id = p_trip_id;

  insert into lists (id, trip_id, name, kind, sort_order, subgroup_id, owner_member_id, forked_from_template_id)
  select m.new_id, v_trip.id, l.name, l.kind, l.sort_order,
         (select new_id from _sg_map where old_id = l.subgroup_id),
         (select new_id from _member_map where old_id = l.owner_member_id),
         l.forked_from_template_id
  from lists l join _list_map m on m.old_id = l.id
  where l.trip_id = p_trip_id;

  insert into items (
    list_id, name, category, quantity_needed, notes, status, charge_state,
    pack_last, sort_order, for_member_id, is_gear
  )
  select m.new_id, i.name, i.category, i.quantity_needed, i.notes,
         'unclaimed',
         case when i.charge_state is not null then 'needs_charge'::charge_state end,
         i.pack_last,
         i.sort_order,
         (select new_id from _member_map where old_id = i.for_member_id),
         i.is_gear
  from items i join _list_map m on m.old_id = i.list_id;

  insert into next_time_notes (trip_id, note)
  select v_trip.id, note from next_time_notes
  where trip_id = p_trip_id and done = false;

  update next_time_notes set done = true
  where trip_id = p_trip_id and done = false;

  return v_trip;
end;
$$;
