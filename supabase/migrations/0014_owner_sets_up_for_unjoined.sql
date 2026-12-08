-- The organiser problem: whoever starts a trip usually holds the data.
--
-- Nadia and Callum kept their packing list in a spreadsheet and handed it to
-- Simon, who created the trip. Simon can't put it anywhere useful: their
-- household's lists are theirs, and can_write_list() correctly refuses him.
-- Nobody who *is* allowed exists yet, because neither of them has an account.
-- The list has nowhere to land.
--
-- The narrow fix: the trip owner may write to a subgroup's lists **while
-- nobody in that subgroup has joined**. The moment Nadia claims her name via
-- the invite link, her household becomes hers alone and the owner is locked
-- out again — the permission stops existing rather than needing to be taken
-- away.
--
-- This deliberately isn't an admin mode. It grants exactly one thing (set up
-- for people who can't yet act for themselves), it revokes itself, and it's
-- as true after launch as during development, so there's nothing to remember
-- to remove. Arbitrary data surgery belongs in a migration run with the
-- database password, not in a bypass wired into the app.

create or replace function public.subgroup_has_joined_member(p_subgroup_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from trip_members
    where subgroup_id = p_subgroup_id and user_id is not null
  );
$$;

grant execute on function public.subgroup_has_joined_member(uuid) to authenticated;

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
      and (
        -- Whole-group, or your own household: unchanged.
        l.subgroup_id is null
        or l.subgroup_id = tm.subgroup_id
        -- Or you own the trip and that household has nobody in it who can
        -- act for themselves yet.
        or (
          tm.role = 'owner'
          and not subgroup_has_joined_member(l.subgroup_id)
        )
      )
  );
$$;

grant execute on function public.can_write_list(uuid) to authenticated;

-- create_list carries its own copy of the rule (it has no list to check yet),
-- so it needs the same allowance.
create or replace function public.create_list(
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

  select coalesce(max(sort_order), -1) + 1 into v_sort from lists where trip_id = p_trip_id;

  insert into lists (trip_id, name, kind, sort_order, subgroup_id)
  values (p_trip_id, p_name, coalesce(p_kind, 'custom')::list_kind, v_sort, p_subgroup_id)
  returning * into v_list;

  return v_list;
end;
$$;

grant execute on function public.create_list(uuid, text, text, uuid) to authenticated;

-- Same for applying a template into another household's scope.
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
