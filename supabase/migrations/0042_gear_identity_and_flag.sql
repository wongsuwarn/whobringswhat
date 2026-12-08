-- Groundwork for household gear memory: a person needs an identity that
-- survives independently of any one trip before "Marcus usually brings the
-- tent" can mean anything across years.
--
-- trip_members is trip-scoped (unique(trip_id, user_id)) and gets fully
-- re-created with new ids on every clone_trip — there is no existing row
-- that means "this person" across trips. The only thing that already
-- persists is auth.users.id, and that's null for anyone who joined by name
-- and hasn't linked an account yet, which per the join flow is the common
-- case, not the edge case.
--
-- trip_members.person_key is a synthetic, opaque grouping key (no FK — it
-- doesn't reference a row, it just groups them):
--   * minted once, when a real (non-dependent) member's row is first
--     created, in create_trip_with_owner, add_trip_member and
--     join_trip_via_token's new-member branch;
--   * reused, not re-minted, when the joining account already holds a
--     person_key from a previous trip (via auth.users.id) — free continuity
--     for anyone who's used the app more than once;
--   * threaded forward by clone_trip's existing member-copy step, alongside
--     user_id and display_name — this is the load-bearing path, since it's
--     what lets a name-only member's identity (and later, gear history)
--     survive "start next trip" without ever requiring an account.
-- Linking an account later (claiming a named row) doesn't need to touch
-- person_key — it was already minted when the row was created.
--
-- Scope is deliberately narrow: two independently-created trips with a
-- name-only "Marcus" on each won't share a key. No manual merge tool in v1.

alter table trip_members add column person_key uuid;

-- Durable equipment vs. a consumable, so gear memory (and the wrap-up
-- "did it come home" screen) has something to key off besides "any claim on
-- a whole-group list", which today also catches a bag of marshmallows.
-- Explicit, not inferred from repeated claims — inference would silently
-- start treating three trips of marshmallows as gear.
alter table items add column is_gear boolean not null default false;

-- Shared minting/reuse logic: given an account, hand back its existing
-- person_key if it has one from any other trip, otherwise mint one.
create function public.mint_or_reuse_person_key(p_user_id uuid)
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (select person_key from trip_members
     where user_id = p_user_id and person_key is not null
     limit 1),
    gen_random_uuid()
  );
$$;

-- create_trip_with_owner: same signature as 0038, body only.
create or replace function public.create_trip_with_owner(
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_display_name text,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false,
  p_kind text default 'trip',
  p_start_time time default null,
  p_postcode text default null
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip trips;
  v_uid uuid := auth.uid();
  v_kind text := case when p_kind = 'event' then 'event' else 'trip' end;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto, kind, start_time, postcode
  )
  values (
    p_name, p_type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    nullif(trim(coalesce(p_location, '')), ''),
    coalesce(p_name_is_auto, false),
    v_kind,
    p_start_time,
    upper(nullif(trim(coalesce(p_postcode, '')), ''))
  )
  returning * into v_trip;

  insert into trip_members (trip_id, user_id, display_name, role, person_key)
  values (v_trip.id, v_uid, p_display_name, 'owner', mint_or_reuse_person_key(v_uid));

  insert into lists (trip_id, name, kind, sort_order)
  values (
    v_trip.id,
    case when v_kind = 'event' then 'Bring' else 'Packing' end,
    'packing',
    0
  );

  return v_trip;
end;
$$;

-- add_trip_member (0013): a name-only member has no account yet, so there's
-- nothing to reuse from — always mint fresh. Same signature.
create or replace function public.add_trip_member(
  p_trip_id uuid,
  p_display_name text,
  p_is_dependent boolean default false
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member trip_members;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if coalesce(trim(p_display_name), '') = '' then
    raise exception 'name is required';
  end if;

  insert into trip_members (trip_id, display_name, is_dependent, person_key)
  values (
    p_trip_id, trim(p_display_name), coalesce(p_is_dependent, false),
    case when coalesce(p_is_dependent, false) then null else gen_random_uuid() end
  )
  returning * into v_member;

  return v_member;
end;
$$;

-- join_trip_via_token (0022): same signature. The "that's me" branch links
-- an account to a row that already has a person_key (minted at row
-- creation) — nothing to do there. The "new member" branch mints/reuses one
-- the same way create_trip_with_owner does.
create or replace function public.join_trip_via_token(
  p_token uuid,
  p_member_id uuid default null,
  p_display_name text default null
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_member trip_members;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select id into v_trip_id from trips where share_token = p_token;
  if v_trip_id is null then raise exception 'invalid invite link'; end if;

  -- Already joined: idempotent, hand back the existing membership.
  select * into v_member from trip_members
  where trip_id = v_trip_id and user_id = v_uid;
  if found then return v_member; end if;

  if p_member_id is not null then
    -- "That's me": link this account to a named member nobody owns yet.
    -- Never a dependent — they don't pack their own bag, let alone sign in.
    update trip_members
    set user_id = v_uid
    where id = p_member_id and trip_id = v_trip_id
      and user_id is null and not is_dependent
    returning * into v_member;
    if not found then
      raise exception 'that name is already taken';
    end if;
  else
    if coalesce(trim(p_display_name), '') = '' then
      raise exception 'name is required';
    end if;
    insert into trip_members (trip_id, user_id, display_name, person_key)
    values (v_trip_id, v_uid, trim(p_display_name), mint_or_reuse_person_key(v_uid))
    returning * into v_member;
  end if;

  return v_member;
end;
$$;

-- clone_trip (0038): same signature, propagate person_key alongside user_id
-- and display_name so gear history keeps working on the next trip without
-- ever requiring an account.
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

  insert into trip_members (id, trip_id, subgroup_id, user_id, display_name, role, is_dependent, person_key)
  select mm.new_id,
         v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end,
         tm.is_dependent,
         tm.person_key
  from trip_members tm join _member_map mm on mm.old_id = tm.id
  where tm.trip_id = p_trip_id;

  create temporary table _list_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _list_map (old_id, new_id)
  select id, gen_random_uuid() from lists where trip_id = p_trip_id;

  insert into lists (id, trip_id, name, kind, sort_order, subgroup_id, forked_from_template_id)
  select m.new_id, v_trip.id, l.name, l.kind, l.sort_order,
         (select new_id from _sg_map where old_id = l.subgroup_id),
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

grant execute on function public.mint_or_reuse_person_key(uuid) to authenticated;
