-- Fixes a confirmed data-loss bug (adversarial UX audit, main-chain F-16):
-- the quantity stepper's "+1"/"-1" buttons computed an ABSOLUTE next value
-- client-side (`needed + 1`) from a possibly-stale local copy of `needed`,
-- then sent that absolute value via the general-purpose `update_item` RPC.
-- Two people pressing "+1" within the same realtime-broadcast latency
-- window could see the second press overwrite the first's result instead
-- of composing with it — exactly the concurrent-editing window that's this
-- product's core scenario.
--
-- `update_item` itself must stay absolute-value semantics (renames,
-- category edits, and "Set a number"/"Not sure how many" all legitimately
-- want to set an exact value) — this is a new, narrow RPC for the one
-- caller that actually means "add N to whatever it currently is", one RPC
-- per capability, same convention as set_pack_last/set_item_to_buy/
-- set_item_dietary_tags.
--
-- The whole fix is doing the read-current-value-and-add-delta inside the
-- single UPDATE statement below, not in a separate SELECT beforehand: an
-- UPDATE that references the row's own current column value in its SET
-- clause is safe under Postgres's normal READ COMMITTED concurrent-update
-- handling — a second concurrent UPDATE on the same row blocks on the row
-- lock, then (via EvalPlanQual) re-evaluates its SET clause, floor
-- subquery included, against the first UPDATE's already-committed result.
-- That's what makes two concurrent "+1"s compose to +2 regardless of which
-- request's read happened first.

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
  v_item items;
  v_topic text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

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

grant execute on function public.adjust_item_quantity_needed(uuid, integer, uuid) to authenticated;
