-- apply_template_to_trip / apply_template_to_list gate accessibility on
-- "v_owner is null or v_owner = auth.uid()" — true for a starter template
-- and your own, but a published (0044, visibility = 'public') template
-- owned by someone *else* would fail that check and be previewable but not
-- actually appliable. Same signatures as 0035/0020, body only.

create or replace function public.apply_template_to_list(
  p_list_id uuid,
  p_template_id uuid,
  p_item_ids uuid[] default null
) returns table(added integer, merged integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_visibility text;
  v_sort integer;
  v_ti record;
  v_existing_id uuid;
  v_added integer := 0;
  v_merged integer := 0;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  select owner_user_id, visibility into v_owner, v_visibility
  from list_templates where id = p_template_id;
  if not found then raise exception 'template not found'; end if;
  if v_owner is not null and v_owner <> v_uid and v_visibility <> 'public' then
    raise exception 'template not accessible';
  end if;

  select coalesce(max(sort_order), 0) into v_sort from items where list_id = p_list_id;

  for v_ti in
    select * from template_items
    where template_id = p_template_id
      and (p_item_ids is null or id = any(p_item_ids))
    order by sort_order, id
  loop
    select id into v_existing_id
    from items
    where list_id = p_list_id and lower(trim(name)) = lower(trim(v_ti.name))
    limit 1;

    if v_existing_id is not null then
      update items
      set quantity_needed = quantity_needed + v_ti.quantity_needed
      where id = v_existing_id;
      v_merged := v_merged + 1;
    else
      v_sort := v_sort + 1;
      insert into items (
        list_id, name, category, quantity_needed, notes, pack_last, sort_order
      ) values (
        p_list_id, v_ti.name, v_ti.category, v_ti.quantity_needed, v_ti.notes,
        v_ti.pack_last, v_sort
      );
      v_added := v_added + 1;
    end if;
  end loop;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return query select v_added, v_merged;
end;
$$;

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
  v_visibility text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  if p_subgroup_id is not null
     and not exists (
       select 1 from trip_members
       where trip_id = p_trip_id and user_id = v_uid and subgroup_id = p_subgroup_id
     )
     and not (
       exists (
         select 1 from trip_members
         where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
       )
       and not subgroup_has_joined_member(p_subgroup_id)
     )
  then
    raise exception 'not a member of that subgroup';
  end if;

  select owner_user_id, visibility into v_owner, v_visibility
  from list_templates where id = p_template_id;
  if v_owner is not null and v_owner <> v_uid and v_visibility <> 'public' then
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

  insert into items (
    list_id, name, category, quantity_needed, notes, pack_last, sort_order
  )
  select v_list.id, name, category, quantity_needed, notes, pack_last, sort_order
  from template_items where template_id = p_template_id
  order by sort_order, id;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return v_list;
end;
$$;
