-- RPC functions for: item claiming, list create/delete, item edit/delete,
-- meals, dietary tags, subgroups, and private list templates.
--
-- All mutations go through security definer RPCs rather than direct-table
-- .insert()/.update()/.delete() — see 0002_trip_rpcs_and_fixes.sql for why
-- (Supabase platform bug: auth.uid() isn't reliably visible during
-- direct-table RLS evaluation on this project's ECC-signed JWTs,
-- https://github.com/supabase/supabase/issues/43066). Each function
-- resolves the caller's identity itself and checks trip membership via
-- is_trip_member() before writing.

-- ---------------------------------------------------------------------------
-- Item claiming
-- ---------------------------------------------------------------------------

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

  select l.trip_id into v_trip_id
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;

  if v_trip_id is null then raise exception 'item not found'; end if;
  if not is_trip_member(v_trip_id) then raise exception 'not a trip member'; end if;

  select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;

  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (p_item_id, v_member_id, coalesce(p_quantity, 1), coalesce(p_kind, 'assigned')::item_claim_kind)
  returning * into v_claim;

  update items set status = 'claimed' where id = p_item_id and status = 'unclaimed';

  return v_claim;
end;
$$;
grant execute on function public.claim_item(uuid, integer, text) to authenticated;

create or replace function public.unclaim_item(p_claim_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  delete from item_claims
  where id = p_claim_id
    and trip_member_id in (select id from trip_members where user_id = v_uid)
  returning item_id into v_item_id;

  if v_item_id is not null then
    update items set status = 'unclaimed'
    where id = v_item_id
      and not exists (select 1 from item_claims where item_id = v_item_id);
  end if;
end;
$$;
grant execute on function public.unclaim_item(uuid) to authenticated;

create or replace function public.set_item_status(p_item_id uuid, p_status text) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_item items;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select l.trip_id into v_trip_id from items i join lists l on l.id = i.list_id where i.id = p_item_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;

  update items set status = p_status::item_status where id = p_item_id returning * into v_item;
  return v_item;
end;
$$;
grant execute on function public.set_item_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Lists: create / delete
-- ---------------------------------------------------------------------------

create or replace function public.create_list(p_trip_id uuid, p_name text, p_kind text default 'custom') returns lists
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

  select coalesce(max(sort_order), -1) + 1 into v_sort from lists where trip_id = p_trip_id;

  insert into lists (trip_id, name, kind, sort_order)
  values (p_trip_id, p_name, coalesce(p_kind, 'custom')::list_kind, v_sort)
  returning * into v_list;

  return v_list;
end;
$$;
grant execute on function public.create_list(uuid, text, text) to authenticated;

create or replace function public.delete_list(p_list_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip_id from lists where id = p_list_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;
  delete from lists where id = p_list_id;
end;
$$;
grant execute on function public.delete_list(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Items: edit / delete
-- ---------------------------------------------------------------------------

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
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_item items;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select l.trip_id into v_trip_id from items i join lists l on l.id = i.list_id where i.id = p_item_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;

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
grant execute on function public.update_item(uuid, text, text, integer, text) to authenticated;

create or replace function public.delete_item(p_item_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select l.trip_id into v_trip_id from items i join lists l on l.id = i.list_id where i.id = p_item_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;
  delete from items where id = p_item_id;
end;
$$;
grant execute on function public.delete_item(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Meals
-- ---------------------------------------------------------------------------

create or replace function public.add_meal(
  p_trip_id uuid,
  p_day date,
  p_slot text,
  p_name text,
  p_assigned_to uuid,
  p_notes text
) returns meals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_meal meals;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  insert into meals (trip_id, day, slot, name, assigned_to, notes)
  values (p_trip_id, p_day, nullif(p_slot, '')::meal_slot, p_name, p_assigned_to, nullif(p_notes, ''))
  returning * into v_meal;

  return v_meal;
end;
$$;
grant execute on function public.add_meal(uuid, date, text, text, uuid, text) to authenticated;

create or replace function public.delete_meal(p_meal_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip_id from meals where id = p_meal_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;
  delete from meals where id = p_meal_id;
end;
$$;
grant execute on function public.delete_meal(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Dietary tags
-- ---------------------------------------------------------------------------

create or replace function public.add_dietary_tag(p_trip_member_id uuid, p_tag text) returns dietary_tags
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_tag dietary_tags;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip_id from trip_members where id = p_trip_member_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;

  insert into dietary_tags (trip_member_id, tag) values (p_trip_member_id, p_tag) returning * into v_tag;
  return v_tag;
end;
$$;
grant execute on function public.add_dietary_tag(uuid, text) to authenticated;

create or replace function public.delete_dietary_tag(p_tag_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select tm.trip_id into v_trip_id
  from dietary_tags dt join trip_members tm on tm.id = dt.trip_member_id
  where dt.id = p_tag_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;

  delete from dietary_tags where id = p_tag_id;
end;
$$;
grant execute on function public.delete_dietary_tag(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Subgroups
-- ---------------------------------------------------------------------------

create or replace function public.create_subgroup(p_trip_id uuid, p_name text) returns trip_subgroups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sg trip_subgroups;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  insert into trip_subgroups (trip_id, name) values (p_trip_id, p_name) returning * into v_sg;
  return v_sg;
end;
$$;
grant execute on function public.create_subgroup(uuid, text) to authenticated;

create or replace function public.assign_member_subgroup(p_member_id uuid, p_subgroup_id uuid) returns trip_members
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
  select trip_id into v_trip_id from trip_members where id = p_member_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;

  update trip_members set subgroup_id = p_subgroup_id where id = p_member_id returning * into v_member;
  return v_member;
end;
$$;
grant execute on function public.assign_member_subgroup(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Private list templates (save/reuse — public marketplace is a later phase)
-- ---------------------------------------------------------------------------

create or replace function public.save_list_as_template(p_list_id uuid, p_name text, p_description text) returns list_templates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_template list_templates;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip_id from lists where id = p_list_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;

  insert into list_templates (name, description, owner_user_id, source_list_id)
  values (p_name, nullif(p_description, ''), v_uid, p_list_id)
  returning * into v_template;

  insert into template_items (template_id, name, category, quantity_needed, notes)
  select v_template.id, name, category, quantity_needed, notes
  from items where list_id = p_list_id;

  return v_template;
end;
$$;
grant execute on function public.save_list_as_template(uuid, text, text) to authenticated;

create or replace function public.apply_template_to_trip(p_trip_id uuid, p_template_id uuid, p_list_name text) returns lists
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

  select owner_user_id into v_owner from list_templates where id = p_template_id;
  if v_owner is not null and v_owner <> v_uid then
    raise exception 'template not accessible';
  end if;

  select coalesce(max(sort_order), -1) + 1 into v_sort from lists where trip_id = p_trip_id;

  insert into lists (trip_id, name, kind, sort_order, forked_from_template_id)
  values (
    p_trip_id,
    coalesce(p_list_name, (select name from list_templates where id = p_template_id)),
    'custom',
    v_sort,
    p_template_id
  )
  returning * into v_list;

  insert into items (list_id, name, category, quantity_needed, notes)
  select v_list.id, name, category, quantity_needed, notes
  from template_items where template_id = p_template_id;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return v_list;
end;
$$;
grant execute on function public.apply_template_to_trip(uuid, uuid, text) to authenticated;
