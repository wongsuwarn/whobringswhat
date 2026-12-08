-- Make an item's needed-quantity optional (captain decision — Picnic
-- blankets: a big group often doesn't know how many are needed, but people
-- should still be able to say "I'll bring one" and have the group see the
-- count grow). `items.quantity_needed` becomes nullable; `default 1` stays,
-- so AddItemForm still hands a new item a concrete number — this is an
-- opt-in unset state, not a new default. `template_items.quantity_needed`
-- is deliberately left `not null` — a template's whole point is a curated,
-- explicit list ("Tent x1"), so every write path that copies an `items` row
-- into `template_items` (save/publish_list_as_template below) must coalesce
-- a possibly-unset source quantity to a concrete number.

alter table items
  alter column quantity_needed drop not null;

-- ---------------------------------------------------------------------------
-- 1. update_item gains p_unset_quantity — the only way to explicitly clear
--    quantity_needed to null. Plain `coalesce(p_quantity_needed,
--    quantity_needed)` can't tell "clear it" from "leave unchanged" (both
--    would be NULL going in), same problem 0088 solved for p_borrowed_from
--    with an empty-string sentinel — that trick doesn't work for an integer
--    column, so this is a second explicit flag instead. Defaults to false,
--    so every existing caller (stepper +/-, category chips, the edit form's
--    read-modify-write) keeps today's exact behavior: a passed number sets
--    it, a passed null leaves whatever's already there (numeric or unset)
--    alone.
--
-- Signature gains a parameter — per AGENTS.md's migration-numbering
-- warning, `create or replace` would create an ambiguous overload rather
-- than replacing the original, so drop first.
-- ---------------------------------------------------------------------------

drop function if exists public.update_item(uuid, text, text, integer, text, text, uuid);

create function public.update_item(
  p_item_id uuid,
  p_name text,
  p_category text,
  p_quantity_needed integer,
  p_notes text,
  p_borrowed_from text default null,
  p_mutation_id uuid default null,
  p_unset_quantity boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item items;
  v_trip_id uuid;
  v_topic text;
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
    quantity_needed = case
      when p_unset_quantity then null
      else coalesce(p_quantity_needed, quantity_needed)
    end,
    notes = nullif(p_notes, ''),
    borrowed_from = case
      when p_borrowed_from is null then borrowed_from
      else nullif(p_borrowed_from, '')
    end
  where id = p_item_id
  returning * into v_item;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'update_item',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item)
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object('item', to_jsonb(v_item));
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. apply_template_to_list's merge branch: a template's own quantity is
--    added on top of an existing item's. `null + n` is `null` in SQL, so
--    merging a template item onto an already-unset one would silently null
--    the target rather than establishing the concrete number the template
--    just supplied — coalesce the unset side to 0 first. Same signature as
--    0046, body only.
-- ---------------------------------------------------------------------------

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
      set quantity_needed = coalesce(quantity_needed, 0) + v_ti.quantity_needed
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

-- ---------------------------------------------------------------------------
-- 3. save_list_as_template / publish_list_as_template: both copy real items
--    into template_items, which stays `not null` (see header) — an unset
--    source item would otherwise fail the insert outright. Same signatures
--    as 0070/0093, body only (publish_list_as_template's dependents-in-
--    headcount change from 0093 is preserved).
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
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  insert into list_templates (name, description, owner_user_id, source_list_id)
  values (p_name, p_description, v_uid, p_list_id)
  returning * into v_template;

  insert into template_items (
    template_id, name, category, quantity_needed, notes, pack_last, sort_order
  )
  select v_template.id, name, category, coalesce(quantity_needed, 1), notes,
         pack_last, sort_order
  from items where list_id = p_list_id;

  return v_template;
end;
$$;

create or replace function public.publish_list_as_template(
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
  v_trip trips;
  v_template list_templates;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  select t.* into v_trip from trips t
    join lists l on l.trip_id = t.id where l.id = p_list_id;

  insert into list_templates (
    name, description, owner_user_id, source_list_id, visibility, published_at,
    trip_headcount, trip_nights, trip_season, trip_location, errata
  )
  values (
    p_name, p_description, v_uid, p_list_id, 'public', now(),
    (select count(*) from trip_members where trip_id = v_trip.id),
    case when v_trip.start_date is not null and v_trip.end_date is not null
         then v_trip.end_date - v_trip.start_date end,
    case when v_trip.start_date is not null then
      (array['winter','winter','spring','spring','spring','summer',
             'summer','summer','autumn','autumn','autumn','winter'])[extract(month from v_trip.start_date)::int]
    end,
    v_trip.location,
    (select nullif(string_agg(note, e'\n'), '') from next_time_notes
       where trip_id = v_trip.id and done = false)
  )
  returning * into v_template;

  insert into template_items (template_id, name, category, quantity_needed, notes, pack_last, sort_order)
  select v_template.id, name, category, coalesce(quantity_needed, 1), notes, pack_last, sort_order
  from items where list_id = p_list_id;

  return v_template;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. preview_trip_by_token / resolve_member_invite_token: both compute a
--    per-list gap_count with their own copy of the coverage math (`i.
--    quantity_needed > coalesce(sum(committed), 0)`), which reads NULL for
--    an unset quantity_needed — false in a WHERE clause, so an unset item
--    with zero commitments would silently stop counting as a gap in these
--    two anon-readable previews. Rewritten to match itemHasGap's contract
--    (src/lib/items.ts): unset + zero commitments is still a gap; the first
--    commitment closes it. Same signatures, body only.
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
    'kind', t.kind,
    'location', t.location,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'start_time', t.start_time,
    'date_precision', t.date_precision,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m.id,
        'display_name', m.display_name,
        'linked', m.user_id is not null,
        'is_dependent', m.is_dependent,
        'subgroup_name', sg.name,
        'avatar_color', m.avatar_color
      ) order by m.joined_at)
      from trip_members m
      left join trip_subgroups sg on sg.id = m.subgroup_id
      where m.trip_id = t.id
    ), '[]'::json),
    'lists', coalesce((
      select json_agg(json_build_object(
        'id', l.id,
        'name', l.name,
        'gap_count', (
          select count(*)
          from items i
          where i.list_id = l.id
            and i.status not in ('packed', 'not_needed')
            and (
              select case
                when i.quantity_needed is null then coalesce(sum(c.quantity_claimed), 0) = 0
                else i.quantity_needed > coalesce(sum(c.quantity_claimed), 0)
              end
              from item_claims c
              where c.item_id = i.id and c.kind <> 'offer'
            )
        )
      ) order by l.sort_order)
      from lists l
      where l.trip_id = t.id
        and l.owner_member_id is null
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;

create or replace function public.resolve_member_invite_token(p_token uuid)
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
    'kind', t.kind,
    'location', t.location,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'start_time', t.start_time,
    'date_precision', t.date_precision,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m2.id,
        'display_name', case
          when m2.is_dependent and m2.anonymize_name and not can_see_real_name(m2.id)
            then left(m2.display_name, 1) || '.'
          else m2.display_name
        end,
        'linked', m2.user_id is not null,
        'is_dependent', m2.is_dependent,
        'subgroup_name', sg.name,
        'avatar_color', m2.avatar_color
      ) order by m2.joined_at)
      from trip_members m2
      left join trip_subgroups sg on sg.id = m2.subgroup_id
      where m2.trip_id = t.id
    ), '[]'::json),
    'lists', coalesce((
      select json_agg(json_build_object(
        'id', l.id,
        'name', l.name,
        'gap_count', (
          select count(*)
          from items i
          where i.list_id = l.id
            and i.status not in ('packed', 'not_needed')
            and (
              select case
                when i.quantity_needed is null then coalesce(sum(c.quantity_claimed), 0) = 0
                else i.quantity_needed > coalesce(sum(c.quantity_claimed), 0)
              end
              from item_claims c
              where c.item_id = i.id and c.kind <> 'offer'
            )
        )
      ) order by l.sort_order)
      from lists l
      where l.trip_id = t.id
        and l.owner_member_id is null
    ), '[]'::json),
    'preselect_member_id', m.id,
    'preselect_name', m.display_name,
    'already_joined', m.user_id is not null
  )
  from trip_members m
  join trips t on t.id = m.trip_id
  where m.invite_token = p_token;
$$;

-- `create or replace` preserves the existing grants (anon, authenticated
-- from 0097) — no re-grant needed here, unlike `update_item` above, which
-- had to be dropped first for the new parameter.

-- ---------------------------------------------------------------------------
-- 5. ops_activation_funnel's "first gap closed" stage: `committed >=
--    quantity_needed` reads NULL (excluded) for an unset-quantity item, so
--    a real first commitment on one would never register as closing a gap
--    for this founder-only funnel. Matches itemHasGap's contract, per this
--    function's own comment ("matching itemProgress()'s commitment
--    definition"). Same signature as 0094, body only.
-- ---------------------------------------------------------------------------

create or replace function public.ops_activation_funnel(p_founder_email text, p_excluded_emails text[])
returns jsonb
language sql
security definer
set search_path = public
as $$
with test_ids as (
  select id from test_account_ids(p_founder_email, p_excluded_emails)
),
real_trips as (
  select t.id, t.created_by
  from trips t
  where not t.is_demo
    and (
      (t.created_by is not null and t.created_by not in (select id from test_ids))
      or (
        t.created_by is null
        and exists (
          select 1 from trip_members m
          where m.trip_id = t.id
            and m.user_id is not null
            and m.user_id not in (select id from test_ids)
        )
      )
    )
),
joined_trips as (
  select distinct m.trip_id
  from trip_members m
  join real_trips rt on rt.id = m.trip_id
  where m.user_id is not null
    and m.user_id is distinct from rt.created_by
    and m.user_id not in (select id from test_ids)
),
committed_per_item as (
  select l.trip_id, i.quantity_needed, sum(ic.quantity_claimed) as committed
  from item_claims ic
  join items i on i.id = ic.item_id
  join lists l on l.id = i.list_id
  join joined_trips jt on jt.trip_id = l.trip_id
  where ic.kind = 'assigned'
  group by l.trip_id, i.id, i.quantity_needed
),
gap_closed_trips as (
  select distinct trip_id
  from committed_per_item
  where (quantity_needed is null and committed >= 1)
     or (quantity_needed is not null and committed >= quantity_needed)
)
select jsonb_build_object(
  'created', (select count(*) from real_trips),
  'joined', (select count(*) from joined_trips),
  'gap_closed', (select count(*) from gap_closed_trips)
)
$$;

revoke all on function public.ops_activation_funnel(text, text[]) from public, anon, authenticated;
grant execute on function public.ops_activation_funnel(text, text[]) to service_role;
