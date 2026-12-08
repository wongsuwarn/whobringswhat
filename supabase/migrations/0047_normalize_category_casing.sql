-- Category redundancy: "Toiletries" and "toiletries" (or a trailing space)
-- currently fork into two chips/suggestions because getTripCategories()
-- dedupes on exact trimmed text. This migration is the write-side half of
-- the fix: when a category is set, normalize it to whatever casing already
-- dominates on the trip, so a new typo-cased entry doesn't fork the
-- vocabulary. The display-side half (getTripCategories, in
-- src/lib/data/trips.ts) dedupes and picks a canonical casing the same way
-- — most-frequent exact casing wins, tie-broken by whichever sorts first —
-- and the two MUST stay in agreement, or a category chip's "active"
-- highlight can disagree with what's actually stored.
--
-- Deliberately exact-match only (case/whitespace-insensitive). Fuzzy or
-- synonym matching ("camp" vs "camping") is a separate, harder product
-- decision and out of scope here.
--
-- None of the four functions below change signature, so plain
-- `create or replace function` is enough — the "drop function first" rule
-- only applies when a parameter list changes.

create or replace function public.resolve_category_casing(
  p_trip_id uuid,
  p_category text
) returns text
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (
      select i.category
      from items i
      join lists l on l.id = i.list_id
      where l.trip_id = p_trip_id
        and i.category is not null
        and lower(trim(i.category)) = lower(trim(nullif(trim(p_category), '')))
      group by i.category
      order by count(*) desc, i.category
      limit 1
    ),
    nullif(trim(p_category), '')
  );
$$;

grant execute on function public.resolve_category_casing(uuid, text) to authenticated;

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
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select l.trip_id into v_trip_id
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;

  update items set
    name = coalesce(p_name, name),
    category = resolve_category_casing(v_trip_id, p_category),
    quantity_needed = coalesce(p_quantity_needed, quantity_needed),
    notes = nullif(p_notes, '')
  where id = p_item_id
  returning * into v_item;

  return v_item;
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
    resolve_category_casing(v_trip_id, p_category),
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
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be an array'; end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'too many rows in one import (max 500)';
  end if;

  select trip_id into v_trip_id from lists where id = p_list_id;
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
        resolve_category_casing(v_trip_id, v_row->>'category'),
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
  v_trip_id uuid;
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
    -- The bulk-edit UI only ever operates within one list at a time, so the
    -- first affected list's trip is the right (and only) trip to resolve
    -- casing against.
    select trip_id into v_trip_id from lists where id = v_list_ids[1];
    update items set category = resolve_category_casing(v_trip_id, p_value)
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
