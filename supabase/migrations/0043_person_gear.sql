-- Household gear memory: what a person has actually packed before, so the
-- next trip can suggest it instead of starting from nothing.
--
-- person_gear has no trip_id, so there's no sensible RLS SELECT policy to
-- write for it (nothing to scope a "trip member" check against) — instead
-- it has no client-reachable policy at all, and is served entirely through
-- security-definer RPCs that resolve auth.uid() themselves, same as every
-- other write surface in this app.

create table person_gear (
  id uuid primary key default gen_random_uuid(),
  person_key uuid not null,
  name text not null,
  name_key text not null, -- lower(trim(name)), for case/whitespace-insensitive matching
  category text,
  times_brought integer not null default 1,
  last_trip_id uuid references trips (id) on delete set null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (person_key, name_key)
);

create index person_gear_person_key_idx on person_gear (person_key);

-- set_item_status (0027): gains a side effect alongside the existing
-- pack-implies-claim one. Marking a gear item packed is the actual signal
-- that someone brought it (not merely claimed and then forgot) — so gear
-- memory is built from what people packed, not from abandoned claims. Same
-- signature as 0027, body only.
create or replace function public.set_item_status(p_item_id uuid, p_status text) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_member_id uuid;
  v_claim_count int;
  v_item items;
  v_is_gear boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select l.trip_id into v_trip_id from items i join lists l on l.id = i.list_id where i.id = p_item_id;
  if v_trip_id is null or not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  if p_status in ('packed', 'need_to_buy') then
    select count(*) into v_claim_count from item_claims where item_id = p_item_id;
    if v_claim_count = 0 then
      select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
      if v_member_id is not null then
        insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
        values (p_item_id, v_member_id, 1, 'assigned')
        on conflict (item_id, trip_member_id, kind) do nothing;
      end if;
    end if;
  end if;

  if p_status = 'packed' then
    select is_gear into v_is_gear from items where id = p_item_id;
    if v_is_gear then
      insert into person_gear (person_key, name, name_key, category, last_trip_id)
      select tm.person_key, i.name, lower(trim(i.name)), i.category, v_trip_id
      from item_claims c
      join trip_members tm on tm.id = c.trip_member_id
      join items i on i.id = c.item_id
      where c.item_id = p_item_id and c.kind = 'assigned' and tm.person_key is not null
      on conflict (person_key, name_key) do update
        set times_brought = person_gear.times_brought + 1,
            last_seen_at = now(),
            last_trip_id = excluded.last_trip_id,
            category = excluded.category;
    end if;
  end if;

  update items set status = p_status::item_status where id = p_item_id returning * into v_item;
  return v_item;
end;
$$;

-- Read-only: what does this trip's crew usually bring that isn't already on
-- a list here? Matched via trip_members.person_key on the new trip against
-- person_gear, name-matched the same case/whitespace-insensitive way
-- apply_template_to_list already merges by name.
create function public.suggest_gear_for_trip(p_trip_id uuid)
returns table (
  trip_member_id uuid,
  display_name text,
  person_gear_id uuid,
  name text,
  category text,
  times_brought integer,
  suggested_list_id uuid
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  return query
  select
    tm.id as trip_member_id,
    tm.display_name,
    pg.id as person_gear_id,
    pg.name,
    pg.category,
    pg.times_brought,
    coalesce(
      (select l.id from lists l
       where l.trip_id = p_trip_id and l.subgroup_id = tm.subgroup_id
       order by l.sort_order limit 1),
      (select l.id from lists l
       where l.trip_id = p_trip_id and l.subgroup_id is null
       order by l.sort_order limit 1)
    ) as suggested_list_id
  from trip_members tm
  join person_gear pg on pg.person_key = tm.person_key
  where tm.trip_id = p_trip_id
    and not exists (
      select 1 from items i
      join lists l on l.id = i.list_id
      where l.trip_id = p_trip_id
        and lower(trim(i.name)) = pg.name_key
    )
  order by pg.times_brought desc, pg.last_seen_at desc;
end;
$$;

-- Accept one suggestion: find-or-create the item on the target list
-- (merge-by-name, same rule apply_template_to_list uses) and claim it for
-- that member — same shape as claim_item's "claim on someone else's behalf".
create function public.accept_gear_suggestion(
  p_trip_id uuid,
  p_person_gear_id uuid,
  p_trip_member_id uuid,
  p_list_id uuid
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gear person_gear;
  v_item items;
  v_item_id uuid;
  v_sort integer;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;
  if not exists (
    select 1 from trip_members where id = p_trip_member_id and trip_id = p_trip_id
  ) then
    raise exception 'not a member of this trip';
  end if;

  select * into v_gear from person_gear where id = p_person_gear_id;
  if v_gear.id is null then raise exception 'gear not found'; end if;

  select id into v_item_id
  from items
  where list_id = p_list_id and lower(trim(name)) = v_gear.name_key
  limit 1;

  if v_item_id is null then
    select coalesce(max(sort_order), 0) + 1 into v_sort from items where list_id = p_list_id;
    insert into items (list_id, name, category, quantity_needed, sort_order, is_gear)
    values (p_list_id, v_gear.name, v_gear.category, 1, v_sort, true)
    returning id into v_item_id;
  end if;

  perform claim_item(v_item_id, 1, 'assigned', p_trip_member_id);

  select * into v_item from items where id = v_item_id;
  return v_item;
end;
$$;

grant execute on function public.suggest_gear_for_trip(uuid) to authenticated;
grant execute on function public.accept_gear_suggestion(uuid, uuid, uuid, uuid) to authenticated;
