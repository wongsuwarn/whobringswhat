-- Captain decision (2026-07-31): "packed" is now private to the claimant.
-- Everyone else on the trip still sees WHO claimed an item (needed for
-- coordination — avoiding duplicate buying, spotting real gaps) but must not
-- be able to tell whether that person has actually packed it yet. Only the
-- 'packed' value of items.status is sensitive; unclaimed/not_needed/
-- need_to_buy carry no personal-readiness signal and stay visible to
-- everyone exactly as today. The rule: a non-claimant who would see
-- status = 'packed' on an item they didn't claim instead sees 'claimed'.
-- The claimant themself (anyone with an item_claims row on the item,
-- assigned or offer — an item's packed state is a fact about the whole
-- item, not one claimant's slice of a split commitment) and the acting
-- user's own RPC return value always see the true value. This is view/
-- read-side masking only — nothing about what's stored changes.
--
-- Two leaks, two fixes:
--
-- 1. READS. getTripLists/getList do a plain nested select against the raw
--    `items` table (`*, item_claims(*, trip_members(...))`), scoped only by
--    0070's row-level RLS — row-level, not column-level, so it returns the
--    true status to every trip member regardless of who claimed the item.
--    Fixed with a view, `items_visible`, masking the one column that needs
--    it. PostgREST infers a view's foreign keys from its base table as long
--    as the FK columns are included in the view's own top-level SELECT
--    (confirmed against current PostgREST docs, "Foreign Key Joins on
--    Views") — `list_id` and `id` are both passed through unrenamed here,
--    so `lists -> items_visible -> item_claims` embeds exactly like
--    `lists -> items -> item_claims` did. `security_invoker = true` (PG15+;
--    this project runs PG17) makes the view evaluate RLS as the calling
--    role against the base `items` table, rather than running as the view
--    owner — so it inherits 0070's read scoping (personal lists, etc.)
--    automatically instead of needing its own copy of that logic.
--
-- 2. THE REALTIME BROADCAST. Every Tier-1 RPC that broadcasts item state
--    (0078) calls `realtime.send(jsonb_build_object(..., 'item',
--    to_jsonb(v_item), ...), 'mutation', v_topic, true)` against the
--    whole-trip topic — broadcasting the TRUE status live to every
--    subscribed member the instant someone ticks an item, regardless of the
--    read-path fix above. One `realtime.send` call reaches every
--    subscriber uniformly, so there is no per-recipient masking to do here:
--    the broadcast payload must always carry the masked value, full stop.
--    `mask_item_status_for_broadcast` builds that copy; every Tier-1 RPC's
--    `realtime.send` call is repointed at it. Each RPC's own JSONB *return*
--    value (used for the acting user's own optimistic paint) is untouched —
--    the acting user always sees their own real state directly from their
--    own RPC call, which is correct as-is.
--
-- ACCEPTED GAP (v1, per captain brief — not fixed here, and not attempted):
-- because the broadcast is unconditionally masked on the one shared
-- trip-wide topic, the claimant's OWN other open devices/tabs (phone and
-- laptop open at once) only see their own packed tick reflected on refresh,
-- not live via broadcast. A `member:<id>`-scoped second broadcast for this
-- would need its own topic/authorization work (mirroring 0077's
-- `member:<trip_member_id>` shape) and is deliberately left out rather than
-- built speculatively.

-- ---------------------------------------------------------------------------
-- 1. Read-side masking.
-- ---------------------------------------------------------------------------

create function public.is_item_claimant(p_item_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from item_claims c
    join trip_members tm on tm.id = c.trip_member_id
    where c.item_id = p_item_id and tm.user_id = auth.uid()
  );
$$;

grant execute on function public.is_item_claimant(uuid) to authenticated, anon;

-- Every items column, `status` replaced with its masked form. Deliberately
-- not `select i.*, case ... as status` — Postgres rejects two columns
-- named `status` in one view, so every column is named explicitly.
create view public.items_visible
with (security_invoker = true)
as
select
  i.id,
  i.list_id,
  i.name,
  i.category,
  i.quantity_needed,
  i.notes,
  case
    when i.status = 'packed' and not is_item_claimant(i.id)
      then 'claimed'::item_status
    else i.status
  end as status,
  i.meal_id,
  i.created_by,
  i.created_at,
  i.charge_state,
  i.pack_last,
  i.sort_order,
  i.for_member_id,
  i.is_gear,
  i.updated_at
from items i;

grant select on public.items_visible to authenticated, anon;

-- ---------------------------------------------------------------------------
-- 2. Broadcast-side masking.
-- ---------------------------------------------------------------------------

create function public.mask_item_status_for_broadcast(p_item items)
returns jsonb
language sql
stable
set search_path = public
as $$
  select case
    when p_item.status = 'packed'
      then to_jsonb(p_item) || jsonb_build_object('status', 'claimed')
    else to_jsonb(p_item)
  end;
$$;

-- Re-broadcasts only: every RPC body below is otherwise identical to 0078's.
-- Same signatures, so `create or replace` replaces in place rather than
-- leaving an ambiguous overload behind.

create or replace function public.set_item_status(
  p_item_id uuid,
  p_status text,
  p_mutation_id uuid default null
)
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
  v_topic text;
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

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'set_item_status',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item),
        'claim', case when v_claim.id is null then null else to_jsonb(v_claim) end
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', case when v_claim.id is null then null else to_jsonb(v_claim) end
  );
end;
$$;

create or replace function public.claim_item(
  p_item_id uuid,
  p_quantity integer,
  p_kind text default 'assigned'::text,
  p_member_id uuid default null::uuid,
  p_mutation_id uuid default null
)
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
  v_topic text;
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

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'claim_item',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item),
        'claim', to_jsonb(v_claim)
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', to_jsonb(v_claim)
  );
end;
$$;

create or replace function public.accept_offer(p_claim_id uuid, p_mutation_id uuid default null)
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
  v_topic text;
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

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'accept_offer',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item),
        'claim', to_jsonb(v_claim),
        'deleted_offer_id', v_deleted_offer_id
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', to_jsonb(v_claim),
    'deleted_offer_id', v_deleted_offer_id
  );
end;
$$;

create or replace function public.update_item(
  p_item_id uuid,
  p_name text,
  p_category text,
  p_quantity_needed integer,
  p_notes text,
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
    notes = nullif(p_notes, '')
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

create or replace function public.set_charge_state(
  p_item_id uuid,
  p_state text,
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
  set charge_state = nullif(p_state, '')::charge_state
  where id = p_item_id
  returning * into v_item;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'set_charge_state',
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

create or replace function public.set_pack_last(
  p_item_id uuid,
  p_value boolean,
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

  update items set pack_last = coalesce(p_value, false)
  where id = p_item_id
  returning * into v_item;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'set_pack_last',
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

create or replace function public.set_item_for(
  p_item_id uuid,
  p_member_id uuid,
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

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'set_item_for',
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

create or replace function public.unclaim_item(p_claim_id uuid, p_mutation_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_item_id uuid;
  v_item items;
  v_topic text;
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

    v_topic := list_broadcast_topic(v_item.list_id);
    if v_topic is not null then
      perform realtime.send(
        jsonb_build_object(
          'op', 'unclaim_item',
          'mutation_id', p_mutation_id,
          'claim_id', p_claim_id,
          'item_id', v_item_id,
          'item', mask_item_status_for_broadcast(v_item)
        ),
        'mutation',
        v_topic,
        true
      );
    end if;
  end if;

  return jsonb_build_object(
    'claim_id', p_claim_id,
    'item_id', v_item_id,
    'item', case when v_item.id is null then null else to_jsonb(v_item) end
  );
end;
$$;
