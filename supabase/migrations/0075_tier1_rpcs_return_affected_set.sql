-- Phase 2 of the live-sync rollout (wpt-live-sync-design/report.md §3.3,
-- decisions/tier2-reconciliation.md): the captain's decision was option (i)
-- — change every Tier-1 RPC to return everything it affected, rather than
-- relying on a later realtime echo or re-deriving side effects client-side.
--
-- Each RPC now returns jsonb instead of a bare row/void, since several of
-- them affect more than one table (set_item_status/claim_item/accept_offer
-- also touch item_claims; accept_offer also deletes a row). `returns jsonb`
-- gives every Tier-1 RPC a uniform, PostgREST-predictable shape the client
-- store can reconcile against, rather than two different response shapes
-- for "just a row" vs "a row plus a side effect".
--
-- `create or replace` cannot change a function's return type, so each one
-- is dropped (by its exact argument signature, queried live beforehand)
-- before being recreated. Authorization/security behavior is unchanged —
-- only the RETURNS clause and the final `select`/`return` differ.
--
-- Internal callers were audited before this migration (grepped every
-- `public` function body for calls to these eight names): the only hit is
-- `accept_gear_suggestion`, which calls `claim_item` via `perform` and
-- discards the result — safe under any return type change.

drop function if exists public.set_item_status(p_item_id uuid, p_status text);
drop function if exists public.claim_item(p_item_id uuid, p_quantity integer, p_kind text, p_member_id uuid);
drop function if exists public.accept_offer(p_claim_id uuid);
drop function if exists public.update_item(p_item_id uuid, p_name text, p_category text, p_quantity_needed integer, p_notes text);
drop function if exists public.set_charge_state(p_item_id uuid, p_state text);
drop function if exists public.set_pack_last(p_item_id uuid, p_value boolean);
drop function if exists public.set_item_for(p_item_id uuid, p_member_id uuid);
drop function if exists public.unclaim_item(p_claim_id uuid);

create function public.set_item_status(p_item_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_member_id uuid;
  v_claim_count int;
  v_item items;
  v_claim item_claims;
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
        on conflict (item_id, trip_member_id, kind) do nothing
        returning * into v_claim;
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

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', case when v_claim.id is null then null else to_jsonb(v_claim) end
  );
end;
$$;

create function public.claim_item(p_item_id uuid, p_quantity integer, p_kind text default 'assigned'::text, p_member_id uuid default null::uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_list_owner uuid;
  v_member_id uuid;
  v_claim item_claims;
  v_item items;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select l.trip_id, l.owner_member_id into v_trip_id, v_list_owner
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;

  if p_member_id is not null then
    if not exists (
      select 1 from trip_members where id = p_member_id and trip_id = v_trip_id
    ) then
      raise exception 'not a member of this trip';
    end if;
    if v_list_owner is not null and p_member_id <> v_list_owner then
      raise exception 'nobody else can be put on a personal list';
    end if;
    v_member_id := p_member_id;
  else
    select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
  end if;

  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (p_item_id, v_member_id, coalesce(p_quantity, 1), coalesce(p_kind, 'assigned')::item_claim_kind)
  on conflict (item_id, trip_member_id, kind)
  do update set quantity_claimed = greatest(item_claims.quantity_claimed, excluded.quantity_claimed)
  returning * into v_claim;

  update items set status = 'claimed' where id = p_item_id and status = 'unclaimed';

  select * into v_item from items where id = p_item_id;

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', to_jsonb(v_claim)
  );
end;
$$;

create function public.accept_offer(p_claim_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_offer item_claims;
  v_claim item_claims;
  v_list_id uuid;
  v_item items;
  v_deleted_offer_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select c.* into v_offer
  from item_claims c
  where c.id = p_claim_id and c.kind = 'offer';
  if v_offer.id is null then raise exception 'not an open offer'; end if;

  select i.list_id into v_list_id from items i where i.id = v_offer.item_id;
  if v_list_id is null or not can_write_list(v_list_id) then
    raise exception 'not authorized';
  end if;

  select c.* into v_claim
  from item_claims c
  where c.item_id = v_offer.item_id
    and c.trip_member_id = v_offer.trip_member_id
    and c.kind = 'assigned';

  if v_claim.id is not null then
    update item_claims
    set quantity_claimed = quantity_claimed + v_offer.quantity_claimed
    where id = v_claim.id
    returning * into v_claim;
    delete from item_claims where id = v_offer.id;
    v_deleted_offer_id := v_offer.id;
  else
    update item_claims
    set kind = 'assigned'
    where id = v_offer.id
    returning * into v_claim;
  end if;

  update items set status = 'claimed'
  where id = v_claim.item_id and status = 'unclaimed';

  select * into v_item from items where id = v_claim.item_id;

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', to_jsonb(v_claim),
    'deleted_offer_id', v_deleted_offer_id
  );
end;
$$;

create function public.update_item(p_item_id uuid, p_name text, p_category text, p_quantity_needed integer, p_notes text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item items;
  v_trip_id uuid;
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
    notes = nullif(p_notes, '')
  where id = p_item_id
  returning * into v_item;

  return jsonb_build_object('item', to_jsonb(v_item));
end;
$$;

create function public.set_charge_state(p_item_id uuid, p_state text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  update items
  set charge_state = nullif(p_state, '')::charge_state
  where id = p_item_id
  returning * into v_item;

  return jsonb_build_object('item', to_jsonb(v_item));
end;
$$;

create function public.set_pack_last(p_item_id uuid, p_value boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  update items set pack_last = coalesce(p_value, false)
  where id = p_item_id
  returning * into v_item;

  return jsonb_build_object('item', to_jsonb(v_item));
end;
$$;

create function public.set_item_for(p_item_id uuid, p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item items;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select l.trip_id into v_trip_id
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;
  if v_trip_id is null then raise exception 'item not found'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  if p_member_id is not null and not exists (
    select 1 from trip_members where id = p_member_id and trip_id = v_trip_id
  ) then
    raise exception 'not a member of this trip';
  end if;

  update items set for_member_id = p_member_id
  where id = p_item_id
  returning * into v_item;

  return jsonb_build_object('item', to_jsonb(v_item));
end;
$$;

-- Was `returns void`. Deliberately keeps today's exact authorization
-- behavior: only deletes a claim the caller themselves holds (no
-- can_write_list check, same as before), and silently no-ops — no
-- exception — when the claim id doesn't match one of the caller's own
-- claims. The item row is always selected after, unconditionally, so the
-- client gets truth about `items.status` whether or not the reset branch
-- fired, without re-deriving `if not exists (select 1 from item_claims …)`
-- itself.
create function public.unclaim_item(p_claim_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_item_id uuid;
  v_item items;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  delete from item_claims
  where id = p_claim_id
    and trip_member_id in (select id from trip_members where user_id = v_uid)
  returning item_id into v_item_id;

  if v_item_id is not null then
    update items set status = 'unclaimed'
    where id = v_item_id
      and not exists (select 1 from item_claims where item_id = v_item_id);

    select * into v_item from items where id = v_item_id;
  end if;

  return jsonb_build_object(
    'claim_id', p_claim_id,
    'item_id', v_item_id,
    'item', case when v_item.id is null then null else to_jsonb(v_item) end
  );
end;
$$;
