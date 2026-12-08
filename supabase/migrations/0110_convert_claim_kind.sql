-- Lets someone convert their own existing claim between "I'll bring it"
-- (assigned) and "I have a spare" (offer) — captain-reported gap: quick-add
-- always self-claims as a commitment, and once `myClaim` exists the item
-- sheet had no control that changes an existing claim's *kind*, only full
-- withdrawal (unclaim_item).
--
-- `claim_item` is unique on (item_id, trip_member_id, kind) — calling it
-- again with the other kind for the same member/item would create a SECOND
-- claim row rather than convert the existing one, since kind is part of the
-- uniqueness key. This RPC does the conversion as one atomic write instead:
-- flip `kind` in place when no claim of the target kind already exists for
-- this member/item, or — mirroring accept_offer's own "fold an accepted
-- spare into an existing commitment by summing" shape (AGENTS.md) — merge
-- into the existing target-kind row (sum quantities, delete the source row)
-- when one does. Either branch ends in exactly one claim row of the new
-- kind, never two.

create or replace function public.convert_claim_kind(
  p_claim_id uuid,
  p_mutation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_claim item_claims;
  v_new_kind item_claim_kind;
  v_existing item_claims;
  v_deleted_claim_id uuid;
  v_item items;
  v_topic text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- Only the claim's own owner may convert it — same ownership shape
  -- unclaim_item already uses, not a general can_write_list-only check,
  -- since this is a personal decision about your own commitment/offer.
  select c.* into v_claim
  from item_claims c
  join trip_members m on m.id = c.trip_member_id
  where c.id = p_claim_id and m.user_id = v_uid;

  if v_claim.id is null then raise exception 'not your claim'; end if;

  if not can_write_list((select list_id from items where id = v_claim.item_id)) then
    raise exception 'not authorized';
  end if;

  v_new_kind := case when v_claim.kind = 'assigned' then 'offer' else 'assigned' end;

  select c.* into v_existing
  from item_claims c
  where c.item_id = v_claim.item_id
    and c.trip_member_id = v_claim.trip_member_id
    and c.kind = v_new_kind;

  if v_existing.id is not null then
    update item_claims
    set quantity_claimed = quantity_claimed + v_claim.quantity_claimed
    where id = v_existing.id
    returning * into v_claim;
    delete from item_claims where id = p_claim_id;
    v_deleted_claim_id := p_claim_id;
  else
    update item_claims
    set kind = v_new_kind
    where id = p_claim_id
    returning * into v_claim;
  end if;

  update items set status = 'claimed' where id = v_claim.item_id and status = 'unclaimed';

  select * into v_item from items where id = v_claim.item_id;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'convert_claim_kind',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item),
        'claim', to_jsonb(v_claim),
        'deleted_claim_id', v_deleted_claim_id
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', to_jsonb(v_claim),
    'deleted_claim_id', v_deleted_claim_id
  );
end;
$$;

grant execute on function public.convert_claim_kind(uuid, uuid) to authenticated;
