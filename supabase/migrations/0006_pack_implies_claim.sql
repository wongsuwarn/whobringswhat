-- Marking an item packed (or need-to-buy) is itself a form of claiming it —
-- an item can't be packed in nobody's bag. Previously set_item_status only
-- touched the status field, so clicking "Mark packed" on an unclaimed item
-- left it packed with zero claims, and "I'll bring it" kept showing because,
-- as far as claiming went, nothing had happened. That's the incoherence
-- reported: packing and claiming looked like two unrelated actions when they
-- describe the same commitment.
--
-- Fix: if nobody has claimed the item yet, packing or flagging it need-to-buy
-- claims it for you as a side effect. If someone already has a claim on it —
-- your partner claimed the duvet, you're the one who packs the car — leave
-- their claim alone and just change the status, same as before.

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
        values (p_item_id, v_member_id, 1, 'assigned');
      end if;
    end if;
  end if;

  update items set status = p_status::item_status where id = p_item_id returning * into v_item;
  return v_item;
end;
$$;
