-- Captain decision (2026-08-02, adversarial UX audit F-15, main-chain
-- persona): any member can restructure the plan (rename an item, change its
-- category/quantity/notes) with zero attribution anywhere except "who's
-- bringing something." Captain chose a quiet, factual per-item change line
-- ("Nadia changed the quantity to 3"), explicitly NOT a global activity feed
-- and NOT an audit-log table with history — deliberately scoped to
-- surviving, visible facts only:
--
--   * name/category/quantity/notes edits on an item (update_item,
--     adjust_item_quantity_needed, bulk_update_items' 'category' action —
--     every other Tier-1 item RPC (status, claim, charge, pack_last, to_buy,
--     is_gear, dietary_tags, photo, borrowed_from, for_member) is out of
--     scope: claim/status changes are already attributed via the claimant's
--     own avatar/name, and the rest just aren't part of this decision).
--   * next_time_notes authorship, which already existed (created_by, since
--     0008) and just needed surfacing in the UI — no schema change here.
--
-- No attribution for deletions (there's nowhere to show it — the item's
-- gone) and no attribution for claims/status/packed.
--
-- `last_changed_field` is a narrow addition beyond the two literally-named
-- columns: the acceptance bar is "who AND WHAT changed", and a bare
-- "last touched by" fact can't say "changed the quantity" vs "renamed it".
-- It's a closed set (name/category/quantity/notes — the same four fields
-- this feature tracks), populated by comparing old vs new inside each
-- mutating RPC, never a free-text description — the UI derives the actual
-- sentence from the field name plus the item's own current value, so
-- nothing here duplicates presentation text that could drift from the
-- data. When more than one of the four changes in the same call (the
-- name+notes editor can do this), priority follows the same order the
-- fields are listed above: name, category, quantity, notes.

alter table items
  add column last_changed_by uuid references trip_members (id) on delete set null,
  add column last_changed_at timestamptz,
  add column last_changed_field text
    check (last_changed_field in ('name', 'category', 'quantity', 'notes'));

-- items_visible (0081, security definer since 0084) must carry the three
-- new columns through explicitly — `create or replace view` doesn't reset
-- `security_invoker`, so this stays the same owner-run view the raw-table
-- read-gap fix (0084) established; no grant changes needed since
-- `authenticated` already has select on the view, and `items` itself has
-- had table-level select revoked from authenticated/anon since 0084.
create or replace view public.items_visible
as
select
  i.id, i.list_id, i.name, i.category, i.quantity_needed, i.notes,
  case
    when i.status = 'packed' and not is_item_claimant(i.id)
      then 'claimed'::item_status
    else i.status
  end as status,
  i.meal_id, i.created_by, i.created_at, i.charge_state, i.pack_last,
  i.sort_order, i.for_member_id, i.is_gear, i.updated_at,
  i.borrowed_from, i.borrowed_returned_at, i.to_buy, i.dietary_tags,
  i.item_photo_url, i.item_photo_path,
  i.last_changed_by, i.last_changed_at, i.last_changed_field
from items i
where exists (
  select 1 from lists l
  where l.id = i.list_id
    and is_trip_member(l.trip_id)
    and list_owner_visible(l.owner_member_id)
);

grant select on public.items_visible to authenticated;

-- ---------------------------------------------------------------------------
-- update_item: name/category/quantity/notes all pass through here (the
-- quantity stepper's "Set a number", "Not sure how many", category chips and
-- the sheet's name+notes editor all funnel into this one RPC — confirmed by
-- grep before writing this migration). Same signature as 0101 — body only.
-- ---------------------------------------------------------------------------

create or replace function public.update_item(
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
  v_old items;
  v_item items;
  v_trip_id uuid;
  v_topic text;
  v_actor uuid;
  v_field text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select l.trip_id into v_trip_id
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;

  select * into v_old from items where id = p_item_id;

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

  -- Only a real change to one of the four tracked fields counts — a form
  -- that resubmits a field unchanged (every caller above does this for the
  -- fields it isn't editing) must not manufacture a fake "changed by" fact.
  v_field := case
    when v_item.name is distinct from v_old.name then 'name'
    when v_item.category is distinct from v_old.category then 'category'
    when v_item.quantity_needed is distinct from v_old.quantity_needed then 'quantity'
    when v_item.notes is distinct from v_old.notes then 'notes'
    else null
  end;

  if v_field is not null then
    v_actor := (
      select id from trip_members where trip_id = v_trip_id and user_id = auth.uid()
    );
    update items
    set last_changed_by = v_actor, last_changed_at = now(), last_changed_field = v_field
    where id = p_item_id
    returning * into v_item;
  end if;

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
-- adjust_item_quantity_needed (0109): the stepper's +/- buttons. Always a
-- quantity change unless the delta is absorbed by the floor clamp (e.g. "-1"
-- already at the committed floor) — same signature, body only.
-- ---------------------------------------------------------------------------

create or replace function public.adjust_item_quantity_needed(
  p_item_id uuid,
  p_delta integer,
  p_mutation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_old items;
  v_item items;
  v_topic text;
  v_trip_id uuid;
  v_actor uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select * into v_old from items where id = p_item_id;

  select l.trip_id into v_trip_id
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;

  update items
  set quantity_needed = greatest(
    (
      select coalesce(greatest(1, sum(quantity_claimed) filter (where kind <> 'offer')), 1)
      from item_claims
      where item_id = p_item_id
    ),
    coalesce(quantity_needed, 1) + p_delta
  )
  where id = p_item_id
  returning * into v_item;

  if v_item.id is null then
    raise exception 'item not found';
  end if;

  if v_item.quantity_needed is distinct from v_old.quantity_needed then
    v_actor := (
      select id from trip_members where trip_id = v_trip_id and user_id = auth.uid()
    );
    update items
    set last_changed_by = v_actor, last_changed_at = now(), last_changed_field = 'quantity'
    where id = p_item_id
    returning * into v_item;
  end if;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'adjust_item_quantity_needed',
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
-- bulk_update_items (0098): only the 'category' branch touches a tracked
-- field. `v_category` is computed once (it doesn't vary per row — only
-- `p_value`/`v_trip_id`, both call-scoped) so the per-row "did it actually
-- change" comparison in the SET clause reads cleanly against the old row's
-- own `category` value. Every other branch (status/to_buy/pack_last/
-- charge/for_member/delete) is unchanged and out of this feature's scope.
-- Same signature as 0098 — body only.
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
  v_trip_id uuid;
  v_category text;
  v_actor uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_item_ids is null or array_length(p_item_ids, 1) is null then return 0; end if;
  if array_length(p_item_ids, 1) > 500 then
    raise exception 'too many items in one edit (max 500)';
  end if;

  select array_agg(distinct list_id) into v_list_ids
  from items where id = any(p_item_ids);

  foreach v_list_id in array coalesce(v_list_ids, array[]::uuid[]) loop
    if not can_write_list(v_list_id) then raise exception 'not authorized'; end if;
  end loop;

  if p_action = 'status' then
    update items set status = p_value::item_status where id = any(p_item_ids);
  elsif p_action = 'to_buy' then
    update items set to_buy = (p_value = 'true') where id = any(p_item_ids);
  elsif p_action = 'category' then
    select trip_id into v_trip_id from lists where id = v_list_ids[1];
    v_category := resolve_category_casing(v_trip_id, p_value);
    v_actor := (
      select id from trip_members where trip_id = v_trip_id and user_id = auth.uid()
    );
    update items set
      category = v_category,
      last_changed_by = case
        when category is distinct from v_category then v_actor else last_changed_by end,
      last_changed_at = case
        when category is distinct from v_category then now() else last_changed_at end,
      last_changed_field = case
        when category is distinct from v_category then 'category' else last_changed_field end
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
