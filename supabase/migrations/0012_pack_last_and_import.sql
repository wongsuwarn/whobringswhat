-- Two gaps found by reviewing a real 110-item camping spreadsheet.
--
-- 1. "Tomorrow" — a fifth state the spreadsheet had and we didn't. It marks
--    the things that physically cannot be packed in advance: ice packs in the
--    freezer, the shoes you're wearing, the toothbrush, a child's daily eye
--    drops. It is not "to buy" and not "packed"; it's "handled, but it goes in
--    the car on the way out".
--
--    Modelled as a flag rather than a status, exactly like charge_state: an
--    item can be both "still to buy" AND "grab last", so the two must stay
--    orthogonal. Like charging, it earns its keep by pooling — the Mine tab
--    grows a "grab on the way out" pile beside the "plug in tonight" one.
--
-- 2. Bulk import. Adding a 110-item list one form submission at a time is a
--    migration blocker; import_items takes the whole parsed list in one call.

alter table items add column pack_last boolean not null default false;

create index items_pack_last_idx on items (pack_last) where pack_last;

-- Templates carry the flag too: ice packs are last-minute every single trip.
alter table template_items add column pack_last boolean not null default false;

create or replace function public.set_pack_last(
  p_item_id uuid,
  p_value boolean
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

  update items set pack_last = coalesce(p_value, false)
  where id = p_item_id
  returning * into v_item;

  return v_item;
end;
$$;

grant execute on function public.set_pack_last(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Bulk import. The app parses the pasted text (tab/comma separated, straight
-- out of a spreadsheet) and sends structured rows; this just writes them in
-- one round trip instead of one per item.
-- ---------------------------------------------------------------------------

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
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be an array'; end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'too many rows in one import (max 500)';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_name := trim(coalesce(v_row->>'name', ''));
    v_status := coalesce(nullif(trim(coalesce(v_row->>'status', '')), ''), 'unclaimed');

    if v_name <> '' then
      insert into items (
        list_id, name, category, notes, status, pack_last, quantity_needed
      )
      values (
        p_list_id,
        v_name,
        nullif(trim(coalesce(v_row->>'category', '')), ''),
        nullif(trim(coalesce(v_row->>'notes', '')), ''),
        v_status::item_status,
        coalesce((v_row->>'pack_last')::boolean, false),
        greatest(coalesce((v_row->>'quantity')::integer, 1), 1)
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

grant execute on function public.import_items(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Carry the flag through the paths that copy items.
-- ---------------------------------------------------------------------------

create or replace function public.save_list_as_template(
  p_list_id uuid,
  p_name text,
  p_description text
) returns list_templates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_template list_templates;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member((select trip_id from lists where id = p_list_id)) then
    raise exception 'not authorized';
  end if;

  insert into list_templates (name, description, owner_user_id, source_list_id)
  values (p_name, p_description, v_uid, p_list_id)
  returning * into v_template;

  insert into template_items (template_id, name, category, quantity_needed, notes, pack_last)
  select v_template.id, name, category, quantity_needed, notes, pack_last
  from items where list_id = p_list_id;

  return v_template;
end;
$$;

grant execute on function public.save_list_as_template(uuid, text, text) to authenticated;

create or replace function public.apply_template_to_trip(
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

  insert into items (list_id, name, category, quantity_needed, notes, pack_last)
  select v_list.id, name, category, quantity_needed, notes, pack_last
  from template_items where template_id = p_template_id;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return v_list;
end;
$$;

grant execute on function public.apply_template_to_trip(uuid, uuid, text, uuid) to authenticated;

-- clone_trip: a last-minute item stays last-minute next year.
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

  insert into trip_members (trip_id, subgroup_id, user_id, display_name, role)
  select v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end
  from trip_members tm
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

  insert into items (list_id, name, category, quantity_needed, notes, status, charge_state, pack_last)
  select m.new_id, i.name, i.category, i.quantity_needed, i.notes,
         'unclaimed',
         case when i.charge_state is not null then 'needs_charge'::charge_state end,
         i.pack_last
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
