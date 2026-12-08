-- Joining, offer resolution, claim quantities, meal↔shopping wiring,
-- next-time memory, gear returns, and trip cloning.
--
-- Same ground rules as 0002–0007: every mutation is a security definer RPC
-- that resolves auth.uid() itself (the ECC-JWT RLS bug makes direct-table
-- writes unreliable), and every RPC checks scope before writing.

-- ---------------------------------------------------------------------------
-- add_trip_member: existed only in the live database (created during an
-- earlier session, never captured in a migration). Re-declared here so the
-- migration chain is the source of truth for the whole schema.
-- ---------------------------------------------------------------------------

create or replace function public.add_trip_member(
  p_trip_id uuid,
  p_display_name text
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

  insert into trip_members (trip_id, display_name)
  values (p_trip_id, trim(p_display_name))
  returning * into v_member;

  return v_member;
end;
$$;

grant execute on function public.add_trip_member(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Join flow. A share link is a capability: knowing the token lets you see a
-- small preview and, once signed in, join — either by claiming one of the
-- named-but-unlinked members ("which one are you?") or as a new person.
-- ---------------------------------------------------------------------------

create or replace function public.preview_trip_by_token(p_token uuid)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'id', t.id,
    'name', t.name,
    'type', t.type,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m.id,
        'display_name', m.display_name,
        'linked', m.user_id is not null,
        'subgroup_name', sg.name
      ) order by m.joined_at)
      from trip_members m
      left join trip_subgroups sg on sg.id = m.subgroup_id
      where m.trip_id = t.id
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;

-- The preview must work before sign-in, so anon gets it too. It exposes only
-- what the invite email itself would say: trip name, dates, first names.
grant execute on function public.preview_trip_by_token(uuid) to anon, authenticated;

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
    update trip_members
    set user_id = v_uid
    where id = p_member_id and trip_id = v_trip_id and user_id is null
    returning * into v_member;
    if not found then
      raise exception 'that name is already taken';
    end if;
  else
    if coalesce(trim(p_display_name), '') = '' then
      raise exception 'name is required';
    end if;
    insert into trip_members (trip_id, user_id, display_name)
    values (v_trip_id, v_uid, trim(p_display_name))
    returning * into v_member;
  end if;

  return v_member;
end;
$$;

grant execute on function public.join_trip_via_token(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Offers must be resolvable. "I have a spare" is an open question to the
-- group; accepting it converts the offer into a commitment by the same
-- person, so coverage math and the packing list agree.
-- ---------------------------------------------------------------------------

create or replace function public.accept_offer(p_claim_id uuid)
returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim item_claims;
  v_list_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select i.list_id into v_list_id
  from item_claims c join items i on i.id = c.item_id
  where c.id = p_claim_id;
  if v_list_id is null or not can_write_list(v_list_id) then
    raise exception 'not authorized';
  end if;

  update item_claims
  set kind = 'assigned'
  where id = p_claim_id and kind = 'offer'
  returning * into v_claim;
  if not found then raise exception 'not an open offer'; end if;

  update items set status = 'claimed'
  where id = v_claim.item_id and status = 'unclaimed';

  return v_claim;
end;
$$;

grant execute on function public.accept_offer(uuid) to authenticated;

-- Adjust how many of an item a claim covers ("actually, I can bring 2").
create or replace function public.set_claim_quantity(
  p_claim_id uuid,
  p_quantity integer
) returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim item_claims;
  v_list_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'quantity must be at least 1';
  end if;

  select i.list_id into v_list_id
  from item_claims c join items i on i.id = c.item_id
  where c.id = p_claim_id;
  if v_list_id is null or not can_write_list(v_list_id) then
    raise exception 'not authorized';
  end if;

  update item_claims set quantity_claimed = p_quantity
  where id = p_claim_id
  returning * into v_claim;

  return v_claim;
end;
$$;

grant execute on function public.set_claim_quantity(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Gear returns. The claims table already records which gear crossed between
-- households; after the trip, each of those crossings is either squared away
-- or still in somebody's boot. Any trip member can mark a return — the lender
-- confirming they got it back is as valid as the borrower confirming they
-- dropped it off.
-- ---------------------------------------------------------------------------

alter table item_claims add column returned_at timestamptz;

create or replace function public.set_claim_returned(
  p_claim_id uuid,
  p_returned boolean
) returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim item_claims;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select l.trip_id into v_trip_id
  from item_claims c
  join items i on i.id = c.item_id
  join lists l on l.id = i.list_id
  where c.id = p_claim_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then
    raise exception 'not authorized';
  end if;

  update item_claims
  set returned_at = case when p_returned then now() else null end
  where id = p_claim_id
  returning * into v_claim;

  return v_claim;
end;
$$;

grant execute on function public.set_claim_returned(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Meals feed the shopping list instead of being retyped into it.
-- items.meal_id has existed since 0001; this is the write path that uses it.
-- ---------------------------------------------------------------------------

create or replace function public.update_meal(
  p_meal_id uuid,
  p_name text,
  p_day date,
  p_slot text,
  p_assigned_to uuid,
  p_notes text
) returns meals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meal meals;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip_id from meals where id = p_meal_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then
    raise exception 'not authorized';
  end if;
  if p_assigned_to is not null and not exists (
    select 1 from trip_members where id = p_assigned_to and trip_id = v_trip_id
  ) then
    raise exception 'cook must be a member of this trip';
  end if;

  update meals
  set name = coalesce(nullif(trim(p_name), ''), name),
      day = p_day,
      slot = nullif(p_slot, '')::meal_slot,
      assigned_to = p_assigned_to,
      notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_meal_id
  returning * into v_meal;

  return v_meal;
end;
$$;

grant execute on function public.update_meal(uuid, text, date, text, uuid, text) to authenticated;

create or replace function public.add_meal_ingredients(
  p_meal_id uuid,
  p_list_id uuid,
  p_names text[]
) returns setof items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meal_trip uuid;
  v_list_trip uuid;
  v_name text;
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select trip_id into v_meal_trip from meals where id = p_meal_id;
  select trip_id into v_list_trip from lists where id = p_list_id;
  if v_meal_trip is null or v_list_trip is null or v_meal_trip <> v_list_trip then
    raise exception 'meal and list must belong to the same trip';
  end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  foreach v_name in array p_names loop
    if coalesce(trim(v_name), '') <> '' then
      insert into items (list_id, name, meal_id)
      values (p_list_id, trim(v_name), p_meal_id)
      returning * into v_item;
      return next v_item;
    end if;
  end loop;
end;
$$;

grant execute on function public.add_meal_ingredients(uuid, uuid, text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Next-time memory: the mid-trip "we should have brought a mallet" note,
-- captured in the moment it's true and carried into the next trip.
-- ---------------------------------------------------------------------------

create table next_time_notes (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  note text not null,
  created_by uuid references trip_members (id) on delete set null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index next_time_notes_trip_id_idx on next_time_notes (trip_id);

alter table next_time_notes enable row level security;

create policy "trip members can view next-time notes" on next_time_notes
  for select using (is_trip_member(trip_id));

create or replace function public.add_next_time_note(
  p_trip_id uuid,
  p_note text
) returns next_time_notes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_note next_time_notes;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'note is required'; end if;

  insert into next_time_notes (trip_id, note, created_by)
  values (
    p_trip_id,
    trim(p_note),
    (select id from trip_members where trip_id = p_trip_id and user_id = v_uid)
  )
  returning * into v_note;

  return v_note;
end;
$$;

grant execute on function public.add_next_time_note(uuid, text) to authenticated;

create or replace function public.set_next_time_note_done(
  p_note_id uuid,
  p_done boolean
) returns next_time_notes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note next_time_notes;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member((select trip_id from next_time_notes where id = p_note_id)) then
    raise exception 'not authorized';
  end if;

  update next_time_notes set done = p_done where id = p_note_id
  returning * into v_note;

  return v_note;
end;
$$;

grant execute on function public.set_next_time_note_done(uuid, boolean) to authenticated;

create or replace function public.delete_next_time_note(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member((select trip_id from next_time_notes where id = p_note_id)) then
    raise exception 'not authorized';
  end if;
  delete from next_time_notes where id = p_note_id;
end;
$$;

grant execute on function public.delete_next_time_note(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Clone a trip: same crew, same households, same lists — statuses reset,
-- claims cleared, chargeables flagged flat again. Open next-time notes move
-- across (and are marked done on the source, so they're not double-served).
-- Linked accounts stay linked: "next trip with the same crew" is the point.
-- ---------------------------------------------------------------------------

create or replace function public.clone_trip(
  p_trip_id uuid,
  p_name text,
  p_start_date date default null,
  p_end_date date default null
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

  insert into trips (name, type, start_date, end_date, created_by)
  values (trim(p_name), v_src.type, p_start_date, p_end_date, v_uid)
  returning * into v_trip;

  -- Subgroups, keeping an old→new mapping for members and lists.
  create temporary table _sg_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _sg_map (old_id, new_id)
  select id, gen_random_uuid() from trip_subgroups where trip_id = p_trip_id;

  insert into trip_subgroups (id, trip_id, name)
  select m.new_id, v_trip.id, sg.name
  from trip_subgroups sg join _sg_map m on m.old_id = sg.id
  where sg.trip_id = p_trip_id;

  -- Members: the caller becomes owner of the clone, everyone else comes
  -- along as a member with their account link (if any) intact.
  insert into trip_members (trip_id, subgroup_id, user_id, display_name, role)
  select v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end
  from trip_members tm
  where tm.trip_id = p_trip_id;

  -- Lists and items. Statuses reset; anything chargeable starts flat;
  -- claims and meal links deliberately don't survive.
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

  insert into items (list_id, name, category, quantity_needed, notes, status, charge_state)
  select m.new_id, i.name, i.category, i.quantity_needed, i.notes,
         'unclaimed',
         case when i.charge_state is not null then 'needs_charge'::charge_state end
  from items i join _list_map m on m.old_id = i.list_id;

  -- Open lessons from last time surface on the new trip's inbox.
  insert into next_time_notes (trip_id, note)
  select v_trip.id, note from next_time_notes
  where trip_id = p_trip_id and done = false;

  update next_time_notes set done = true
  where trip_id = p_trip_id and done = false;

  return v_trip;
end;
$$;

grant execute on function public.clone_trip(uuid, text, date, date) to authenticated;
