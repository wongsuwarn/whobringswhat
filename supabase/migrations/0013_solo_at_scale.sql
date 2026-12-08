-- Serving the solo packer with a big list: the person packing for a whole
-- household, whose list is 110 items long and who has nobody to share it with.
--
-- Three schema additions:
--
--  * items.sort_order — her list has a deliberate order built up over years,
--    and a pasted list should stay in the order it was pasted.
--
--  * items.for_member_id — whose stuff it is, which is a different question
--    from who's bringing it. "Alfie nappies", "Jack's eye drops" and
--    "Books for both kids" are all brought by Nadia; what she needs when
--    packing Alfie's bag is everything *for Alfie*.
--
--  * trip_members.is_dependent — and this is what makes the above safe. A
--    three-year-old is on the trip but doesn't pack; adding him must not turn
--    a solo trip into a "group trip" full of claim/coverage vocabulary he can
--    never participate in. Dependents don't count toward group-ness and can't
--    hold claims; they exist so items can belong to them.

alter table items add column sort_order integer not null default 0;
alter table items add column for_member_id uuid references trip_members (id) on delete set null;
alter table trip_members add column is_dependent boolean not null default false;

create index items_for_member_id_idx on items (for_member_id) where for_member_id is not null;

-- Existing rows: preserve the order they were created in.
--
-- Caveat, found the hard way: a list that arrived through import_items was
-- written in a single transaction, so every row shares one created_at and
-- this tiebreaks on a random uuid — those lists come out arbitrarily ordered
-- and the original order is genuinely unrecoverable (ctid is no help once any
-- row has been updated). It only bites lists bulk-imported before this
-- migration; import_items now assigns sort_order per row as it inserts, so it
-- can't recur. Re-import such a list if the order matters.
with ordered as (
  select id, row_number() over (partition by list_id order by created_at, id) as rn
  from items
)
update items set sort_order = ordered.rn
from ordered where ordered.id = items.id;

-- ---------------------------------------------------------------------------
-- New items land at the end of their list rather than all sharing 0.
-- ---------------------------------------------------------------------------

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
  v_sort integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  select trip_id into v_trip_id from lists where id = p_list_id;
  select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
  select coalesce(max(sort_order), 0) + 1 into v_sort from items where list_id = p_list_id;

  insert into items (list_id, name, category, quantity_needed, notes, created_by, sort_order)
  values (
    p_list_id,
    p_name,
    nullif(p_category, ''),
    coalesce(p_quantity_needed, 1),
    nullif(p_notes, ''),
    v_member_id,
    v_sort
  )
  returning * into v_item;

  return v_item;
end;
$$;

-- Import keeps the pasted order, which is the whole point of pasting a list
-- someone has already arranged.
create or replace function public.import_items(
  p_list_id uuid,
  p_rows jsonb
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_name text;
  v_status text;
  v_count integer := 0;
  v_sort integer;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be an array'; end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'too many rows in one import (max 500)';
  end if;

  select coalesce(max(sort_order), 0) into v_sort from items where list_id = p_list_id;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_name := trim(coalesce(v_row->>'name', ''));
    v_status := coalesce(nullif(trim(coalesce(v_row->>'status', '')), ''), 'unclaimed');

    if v_name <> '' then
      v_sort := v_sort + 1;
      insert into items (
        list_id, name, category, notes, status, pack_last, quantity_needed, sort_order
      )
      values (
        p_list_id,
        v_name,
        nullif(trim(coalesce(v_row->>'category', '')), ''),
        nullif(trim(coalesce(v_row->>'notes', '')), ''),
        v_status::item_status,
        coalesce((v_row->>'pack_last')::boolean, false),
        greatest(coalesce((v_row->>'quantity')::integer, 1), 1),
        v_sort
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reordering. Swaps with the neighbour in the same list and category, so
-- moving an item never silently teleports it out of its section.
-- ---------------------------------------------------------------------------

create or replace function public.move_item(
  p_item_id uuid,
  p_direction text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
  v_other items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into v_item from items where id = p_item_id;
  if v_item.id is null then raise exception 'item not found'; end if;
  if not can_write_list(v_item.list_id) then raise exception 'not authorized'; end if;

  if p_direction = 'up' then
    select * into v_other from items
    where list_id = v_item.list_id
      and coalesce(category, '') = coalesce(v_item.category, '')
      and (sort_order, id) < (v_item.sort_order, v_item.id)
    order by sort_order desc, id desc
    limit 1;
  else
    select * into v_other from items
    where list_id = v_item.list_id
      and coalesce(category, '') = coalesce(v_item.category, '')
      and (sort_order, id) > (v_item.sort_order, v_item.id)
    order by sort_order asc, id asc
    limit 1;
  end if;

  if v_other.id is null then return; end if;

  update items set sort_order = v_other.sort_order where id = v_item.id;
  update items set sort_order = v_item.sort_order where id = v_other.id;
end;
$$;

grant execute on function public.move_item(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Whose stuff is it. Distinct from who's bringing it (item_claims) — on a
-- one-adult trip everything is brought by the same person, and the useful
-- question is which bag it goes in.
-- ---------------------------------------------------------------------------

create or replace function public.set_item_for(
  p_item_id uuid,
  p_member_id uuid
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select l.trip_id into v_trip_id
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;
  if v_trip_id is null then raise exception 'item not found'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  if p_member_id is not null and not exists (
    select 1 from trip_members where id = p_member_id and trip_id = v_trip_id
  ) then
    raise exception 'not a member of this trip';
  end if;

  update items set for_member_id = p_member_id
  where id = p_item_id
  returning * into v_item;

  return v_item;
end;
$$;

grant execute on function public.set_item_for(uuid, uuid) to authenticated;

-- Someone who's on the trip but doesn't pack their own bag.
create or replace function public.set_member_dependent(
  p_member_id uuid,
  p_is_dependent boolean
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member trip_members;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip_id from trip_members where id = p_member_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then
    raise exception 'not authorized';
  end if;

  -- Someone with their own account packs their own bag by definition.
  if p_is_dependent and (select user_id from trip_members where id = p_member_id) is not null then
    raise exception 'someone with an account packs their own bag';
  end if;

  update trip_members set is_dependent = coalesce(p_is_dependent, false)
  where id = p_member_id
  returning * into v_member;

  return v_member;
end;
$$;

grant execute on function public.set_member_dependent(uuid, boolean) to authenticated;

-- add_trip_member gains the flag, so "add Alfie, he doesn't pack" is one
-- step. Signature changes, so the old one must go first (create or replace
-- would leave an ambiguous overload behind).
drop function if exists public.add_trip_member(uuid, text);

create function public.add_trip_member(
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

  insert into trip_members (trip_id, display_name, is_dependent)
  values (p_trip_id, trim(p_display_name), coalesce(p_is_dependent, false))
  returning * into v_member;

  return v_member;
end;
$$;

grant execute on function public.add_trip_member(uuid, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Bulk edits. At 110 items, one round trip per correction is the difference
-- between "usable" and "back to the spreadsheet".
-- ---------------------------------------------------------------------------

create or replace function public.bulk_update_items(
  p_item_ids uuid[],
  p_action text,
  p_value text default null
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  v_list_ids uuid[];
  v_list_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_item_ids is null or array_length(p_item_ids, 1) is null then return 0; end if;
  if array_length(p_item_ids, 1) > 500 then
    raise exception 'too many items in one edit (max 500)';
  end if;

  -- Every affected list must be writable — one unauthorized item fails the
  -- whole batch rather than silently applying a partial edit.
  select array_agg(distinct list_id) into v_list_ids
  from items where id = any(p_item_ids);

  foreach v_list_id in array coalesce(v_list_ids, array[]::uuid[]) loop
    if not can_write_list(v_list_id) then raise exception 'not authorized'; end if;
  end loop;

  if p_action = 'status' then
    update items set status = p_value::item_status where id = any(p_item_ids);
  elsif p_action = 'category' then
    update items set category = nullif(trim(coalesce(p_value, '')), '')
    where id = any(p_item_ids);
  elsif p_action = 'pack_last' then
    update items set pack_last = (p_value = 'true') where id = any(p_item_ids);
  elsif p_action = 'charge' then
    update items set charge_state = nullif(p_value, '')::charge_state
    where id = any(p_item_ids);
  elsif p_action = 'for_member' then
    update items set for_member_id = nullif(p_value, '')::uuid
    where id = any(p_item_ids);
  elsif p_action = 'delete' then
    delete from items where id = any(p_item_ids);
  else
    raise exception 'unknown bulk action: %', p_action;
  end if;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.bulk_update_items(uuid[], text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Carry the new columns through the copy paths.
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

  create temporary table _sg_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _sg_map (old_id, new_id)
  select id, gen_random_uuid() from trip_subgroups where trip_id = p_trip_id;

  insert into trip_subgroups (id, trip_id, name)
  select m.new_id, v_trip.id, sg.name
  from trip_subgroups sg join _sg_map m on m.old_id = sg.id
  where sg.trip_id = p_trip_id;

  -- Members keep their identity across the clone so "for Alfie" still
  -- points at Alfie next year.
  create temporary table _member_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _member_map (old_id, new_id)
  select id, gen_random_uuid() from trip_members where trip_id = p_trip_id;

  insert into trip_members (id, trip_id, subgroup_id, user_id, display_name, role, is_dependent)
  select mm.new_id,
         v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end,
         tm.is_dependent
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
    pack_last, sort_order, for_member_id
  )
  select m.new_id, i.name, i.category, i.quantity_needed, i.notes,
         'unclaimed',
         case when i.charge_state is not null then 'needs_charge'::charge_state end,
         i.pack_last,
         i.sort_order,
         (select new_id from _member_map where old_id = i.for_member_id)
  from items i join _list_map m on m.old_id = i.list_id;

  insert into next_time_notes (trip_id, note)
  select v_trip.id, note from next_time_notes
  where trip_id = p_trip_id and done = false;

  update next_time_notes set done = true
  where trip_id = p_trip_id and done = false;

  return v_trip;
end;
$$;

grant execute on function public.clone_trip(uuid, text, date, date) to authenticated;
