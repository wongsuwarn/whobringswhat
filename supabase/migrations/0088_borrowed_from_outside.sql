-- Gear borrowed from someone outside the trip entirely — a neighbour's tent,
-- a friend's cool bag. The existing wrap-up "gear that crossed households"
-- reminder (crossings, (tabs)/page.tsx) only works because both sides of a
-- crossing are trip_members: the household whose list the item is on, and
-- the trip member who claimed it. An external lender has no trip_members row
-- to attach a claim to, so that mechanism has nothing to hook into — this is
-- deliberately NOT folded into claims/households, which don't fit a lender
-- who was never on the trip. Instead: a plain optional annotation on the
-- item itself, independent of claims, so it works even on a solo trip's own
-- personal list (the motivating case: no group, no households, still
-- something to remember to give back).

alter table items
  add column borrowed_from text,
  add column borrowed_returned_at timestamptz;

-- ---------------------------------------------------------------------------
-- 1. update_item gains an optional p_borrowed_from.
-- ---------------------------------------------------------------------------
--
-- NULL means "don't touch" (the default, so every existing caller — the main
-- edit form, the category chips — keeps working unchanged and never wipes a
-- borrowed_from someone already set). An explicit empty string clears it,
-- same convention as p_notes' nullif(p_notes, ''). This is why it can't just
-- use coalesce() like p_name: coalesce can't tell "leave alone" from "clear".
--
-- Signature gains a parameter, so per AGENTS.md's migration-numbering
-- warning: create or replace would create an ambiguous overload rather than
-- replacing the original — drop first.

drop function if exists public.update_item(uuid, text, text, integer, text, uuid);

create function public.update_item(
  p_item_id uuid,
  p_name text,
  p_category text,
  p_quantity_needed integer,
  p_notes text,
  p_borrowed_from text default null,
  p_mutation_id uuid default null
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
    quantity_needed = coalesce(p_quantity_needed, quantity_needed),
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
-- 2. set_item_borrowed_returned — mirrors set_claim_returned's shape exactly
--    (0070): same auth/membership check pattern, same returned_at-style
--    timestamp toggle, so the wrap-up list can treat both sources uniformly.
-- ---------------------------------------------------------------------------

create function public.set_item_borrowed_returned(
  p_item_id uuid,
  p_returned boolean
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
  v_trip_id uuid;
  v_visible boolean;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select l.trip_id, list_owner_visible(l.owner_member_id)
    into v_trip_id, v_visible
  from items i
  join lists l on l.id = i.list_id
  where i.id = p_item_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) or not coalesce(v_visible, false) then
    raise exception 'not authorized';
  end if;

  update items
  set borrowed_returned_at = case when p_returned then now() else null end
  where id = p_item_id
  returning * into v_item;

  return v_item;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. items_visible: plain text field, no packed-status-style masking needed
--    — ordinary item read visibility carries it. Appending columns at the
--    end keeps this a `create or replace view` (adding/removing/reordering
--    columns elsewhere would force a drop).
-- ---------------------------------------------------------------------------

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
  i.borrowed_from, i.borrowed_returned_at
from items i
where exists (
  select 1 from lists l
  where l.id = i.list_id
    and is_trip_member(l.trip_id)
    and list_owner_visible(l.owner_member_id)
);

grant select on public.items_visible to authenticated;
