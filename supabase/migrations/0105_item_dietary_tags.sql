-- Captain decision (2026-08-01): tag a FOOD ITEM with which dietary
-- attributes it satisfies/avoids (vegan, vegetarian, nut-free, dairy-free,
-- gluten-free), shown as icons on the item's row. This is a different,
-- parallel concept from the existing `dietary_tags` table
-- (0001_init.sql:169) — that one is a PERSON's own free-text dietary needs,
-- surfaced on People/Meals. Naming here is deliberately distinct
-- (`items.dietary_tags` the column, `set_item_dietary_tags` the RPC) so the
-- two are never confused at a call site.
--
-- Plain `text[]` column with a closed-set check constraint, not a satellite
-- table: the vocabulary is small and fixed (unlike the person-level tags,
-- which are free text), a row needs to show a small icon per tag rather
-- than free text, and a multiselect naturally saves the whole selected set
-- at once — a satellite table would need an extra join on every item read
-- (ITEMS_WITH_CLAIMS_SELECT etc.) for what's fundamentally a small closed
-- multi-flag set. One RPC doing a full replace, same shape as
-- set_pack_last/set_item_to_buy/set_item_gear.

alter table items
  add column dietary_tags text[] not null default '{}';

alter table items
  add constraint items_dietary_tags_closed_set check (
    dietary_tags <@ array[
      'vegan', 'vegetarian', 'nut-free', 'dairy-free', 'gluten-free'
    ]::text[]
  );

-- ---------------------------------------------------------------------------
-- set_item_dietary_tags: full replace, same Tier-1 shape as set_item_to_buy
-- (jsonb {item} return, broadcast, mutation_id). No pack-implies-claim side
-- effect — dietary tags are a fact about the item, independent of claim/
-- pack state.
-- ---------------------------------------------------------------------------

create or replace function public.set_item_dietary_tags(
  p_item_id uuid,
  p_tags text[],
  p_mutation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item items;
  v_topic text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  update items set dietary_tags = coalesce(p_tags, '{}')
  where id = p_item_id
  returning * into v_item;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'set_item_dietary_tags',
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

grant execute on function public.set_item_dietary_tags(uuid, text[], uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- items_visible: append dietary_tags at the end, same "appending columns
-- keeps this a plain create-or-replace" pattern 0088/0098 established.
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
  i.borrowed_from, i.borrowed_returned_at, i.to_buy, i.dietary_tags
from items i
where exists (
  select 1 from lists l
  where l.id = i.list_id
    and is_trip_member(l.trip_id)
    and list_owner_visible(l.owner_member_id)
);

grant select on public.items_visible to authenticated;
