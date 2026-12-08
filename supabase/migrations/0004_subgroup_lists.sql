-- Subgroup-owned lists.
--
-- A trip has two levels of shared packing, not one:
--   * whole-group items — one first aid kit, one speaker, one bag of camping gas
--   * subgroup items — the duvet Simon & Sophie share, which has nothing to do
--     with what Nadia & Callum sleep under
--
-- Before this migration every list belonged to the trip, so a subgroup's shared
-- items had nowhere to live: on the trip list a duvet reads as one duvet for
-- eleven people. A nullable lists.subgroup_id fixes that — null means the whole
-- group owns the list, set means one subgroup does.
--
-- Deliberately NOT modelled: a per-subgroup item scope on trip lists (i.e.
-- "one duvet per subgroup"). That would force every subgroup to solve the same
-- problem the same way, and they don't — one couple wants a duvet, the next
-- wants sleeping bags, the third is in a campervan. Prompting every subgroup to
-- think about sleeping is a job for list_templates applied per subgroup, where
-- each subgroup edits the result freely.
--
-- Visibility vs. writability: subgroup lists stay readable trip-wide so the
-- group can spot gaps, but only the owning subgroup can write to them.

alter table lists
  add column subgroup_id uuid references trip_subgroups (id) on delete set null;

create index lists_subgroup_id_idx on lists (subgroup_id);

-- Writable when you're a member of the trip AND the list is either whole-group
-- or owned by your own subgroup. For whole-group lists this is exactly the old
-- is_trip_member() behaviour, so existing lists are unaffected.
create or replace function public.can_write_list(p_list_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from lists l
    join trip_members tm
      on tm.trip_id = l.trip_id
     and tm.user_id = auth.uid()
    where l.id = p_list_id
      and (l.subgroup_id is null or l.subgroup_id = tm.subgroup_id)
  );
$$;

grant execute on function public.can_write_list(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- create_list / apply_template_to_trip gain a subgroup target.
-- Dropped and recreated rather than `create or replace`d: adding a parameter
-- creates an overload rather than replacing, leaving an ambiguous pair behind.
-- ---------------------------------------------------------------------------

drop function if exists public.create_list(uuid, text, text);

create function public.create_list(
  p_trip_id uuid,
  p_name text,
  p_kind text default 'custom',
  p_subgroup_id uuid default null
) returns lists
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_list lists;
  v_sort int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  -- You can only create a list for your own subgroup.
  if p_subgroup_id is not null and not exists (
    select 1 from trip_members
    where trip_id = p_trip_id and user_id = v_uid and subgroup_id = p_subgroup_id
  ) then
    raise exception 'not a member of that subgroup';
  end if;

  select coalesce(max(sort_order), -1) + 1 into v_sort from lists where trip_id = p_trip_id;

  insert into lists (trip_id, name, kind, sort_order, subgroup_id)
  values (p_trip_id, p_name, coalesce(p_kind, 'custom')::list_kind, v_sort, p_subgroup_id)
  returning * into v_list;

  return v_list;
end;
$$;

grant execute on function public.create_list(uuid, text, text, uuid) to authenticated;

drop function if exists public.apply_template_to_trip(uuid, uuid, text);

create function public.apply_template_to_trip(
  p_trip_id uuid,
  p_template_id uuid,
  p_list_name text,
  p_subgroup_id uuid default null
) returns lists
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_list lists;
  v_sort int;
  v_owner uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  if p_subgroup_id is not null and not exists (
    select 1 from trip_members
    where trip_id = p_trip_id and user_id = v_uid and subgroup_id = p_subgroup_id
  ) then
    raise exception 'not a member of that subgroup';
  end if;

  select owner_user_id into v_owner from list_templates where id = p_template_id;
  if v_owner is not null and v_owner <> v_uid then
    raise exception 'template not accessible';
  end if;

  select coalesce(max(sort_order), -1) + 1 into v_sort from lists where trip_id = p_trip_id;

  insert into lists (trip_id, name, kind, sort_order, forked_from_template_id, subgroup_id)
  values (
    p_trip_id,
    coalesce(p_list_name, (select name from list_templates where id = p_template_id)),
    'custom',
    v_sort,
    p_template_id,
    p_subgroup_id
  )
  returning * into v_list;

  insert into items (list_id, name, category, quantity_needed, notes)
  select v_list.id, name, category, quantity_needed, notes
  from template_items where template_id = p_template_id;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return v_list;
end;
$$;

grant execute on function public.apply_template_to_trip(uuid, uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Every write against a list or its items now goes through can_write_list().
-- ---------------------------------------------------------------------------

create or replace function public.delete_list(p_list_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;
  delete from lists where id = p_list_id;
end;
$$;

create or replace function public.add_item_to_list(
  p_list_id uuid,
  p_name text,
  p_category text,
  p_quantity_needed integer,
  p_notes text
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
  v_trip_id uuid;
  v_uid uuid := auth.uid();
  v_member_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  select trip_id into v_trip_id from lists where id = p_list_id;
  select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;

  insert into items (list_id, name, category, quantity_needed, notes, created_by)
  values (
    p_list_id,
    p_name,
    nullif(p_category, ''),
    coalesce(p_quantity_needed, 1),
    nullif(p_notes, ''),
    v_member_id
  )
  returning * into v_item;

  return v_item;
end;
$$;

create or replace function public.update_item(
  p_item_id uuid,
  p_name text,
  p_category text,
  p_quantity_needed integer,
  p_notes text
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  update items set
    name = coalesce(p_name, name),
    category = nullif(p_category, ''),
    quantity_needed = coalesce(p_quantity_needed, quantity_needed),
    notes = nullif(p_notes, '')
  where id = p_item_id
  returning * into v_item;

  return v_item;
end;
$$;

create or replace function public.delete_item(p_item_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;
  delete from items where id = p_item_id;
end;
$$;

create or replace function public.set_item_status(p_item_id uuid, p_status text) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  update items set status = p_status::item_status where id = p_item_id returning * into v_item;
  return v_item;
end;
$$;

-- Claiming an item on another subgroup's list would mean volunteering to bring
-- their duvet, which is not a thing anyone wants.
create or replace function public.claim_item(
  p_item_id uuid,
  p_quantity integer,
  p_kind text default 'assigned'
) returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_member_id uuid;
  v_claim item_claims;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select l.trip_id into v_trip_id
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;

  select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;

  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (p_item_id, v_member_id, coalesce(p_quantity, 1), coalesce(p_kind, 'assigned')::item_claim_kind)
  returning * into v_claim;

  update items set status = 'claimed' where id = p_item_id and status = 'unclaimed';

  return v_claim;
end;
$$;
