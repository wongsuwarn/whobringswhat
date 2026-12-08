-- Claiming was self-service only: you could say "I'll bring it," never
-- "Sophie will bring it." That breaks down for exactly the case it's meant
-- to solve — Simon adding Sophie's toothbrush and assigning its packing to
-- her because he doesn't know when she'll get to it herself. Someone has to
-- be able to hand off a task, not just pick one up.
--
-- claim_item gains an optional target member. Omitted, it behaves exactly as
-- before (claim for yourself). Provided, it claims on that member's behalf —
-- gated by the same can_write_list() check as everything else, plus a check
-- that the target is actually a member of this trip.
--
-- Dropped and recreated (not `create or replace`d): adding a parameter
-- changes the function's type signature, so `create or replace` would create
-- a second overload alongside the old one rather than replacing it.

drop function if exists public.claim_item(uuid, integer, text);

create function public.claim_item(
  p_item_id uuid,
  p_quantity integer,
  p_kind text default 'assigned',
  p_member_id uuid default null
) returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_member_id uuid;
  v_claim item_claims;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select l.trip_id into v_trip_id
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;

  if p_member_id is not null then
    if not exists (
      select 1 from trip_members where id = p_member_id and trip_id = v_trip_id
    ) then
      raise exception 'not a member of this trip';
    end if;
    v_member_id := p_member_id;
  else
    select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
  end if;

  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (p_item_id, v_member_id, coalesce(p_quantity, 1), coalesce(p_kind, 'assigned')::item_claim_kind)
  returning * into v_claim;

  update items set status = 'claimed' where id = p_item_id and status = 'unclaimed';

  return v_claim;
end;
$$;

grant execute on function public.claim_item(uuid, integer, text, uuid) to authenticated;
