-- Phase 3 of the live-sync rollout (wpt-live-sync-design/report.md §2.5/§3.3,
-- decisions/realtime-mechanism.md): every Tier-1 RPC now calls realtime.send
-- to the topic list_broadcast_topic() (0077) resolves for the list it just
-- touched, carrying the client-supplied p_mutation_id for echo dedup.
--
-- `create or replace function` — not drop-then-create like 0075 — because
-- only a trailing optional parameter is added (`p_mutation_id uuid default
-- null`) and the return type (jsonb) is unchanged; Postgres allows this
-- without a drop as long as every new parameter has a default, so existing
-- callers that don't pass p_mutation_id keep working (that mutation's own
-- echo just can't be deduped, same as before this migration).
--
-- `delete_item` also gets a broadcast, even though it isn't one of the eight
-- named Tier-1 RPCs: it's the one RPC whose *absence* of a broadcast would
-- make item 5's DELETE re-verification untestable, and it's exactly the
-- scenario report §2.2 rows 2e/3a proved leaked under Postgres Changes.
-- `list_broadcast_topic` is resolved BEFORE the delete — the list row (via
-- items.list_id -> lists) is unaffected, but if `p_item_id` itself were
-- gone by the time the topic lookup ran it would resolve NULL, and no
-- broadcast would fire.
--
-- `post_message` also gets one: `trip_messages` is explicitly part of the
-- store's boundary (decisions/store-boundary.md), and unlike list-CRUD
-- (create_list/delete_list/set_list_scope — deliberately left out of this
-- phase, see the PR description) a new message is a single append with no
-- ordering ambiguity against existing client state, so it doesn't need the
-- updated_at-comparison machinery item/claim reconciliation does.
--
-- Every realtime.send call is skipped when list_broadcast_topic() (or, for
-- post_message's ask/meal anchors, the trip-wide topic) resolves null —
-- realtime.send swallows its own exceptions into a WARNING rather than
-- raising, so a bad topic would otherwise fail completely silently while
-- the RPC still reports success to the caller.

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
        'item', to_jsonb(v_item),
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
        'item', to_jsonb(v_item),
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
        'item', to_jsonb(v_item),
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
        'item', to_jsonb(v_item)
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
        'item', to_jsonb(v_item)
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
        'item', to_jsonb(v_item)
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
        'item', to_jsonb(v_item)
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
          'item', to_jsonb(v_item)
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

-- Not one of the eight Tier-1 RPCs, but see the header: without this, the
-- DELETE-leak re-verification the brief requires (item 5) has nothing to
-- observe. Topic is resolved BEFORE the row is gone.
create or replace function public.delete_item(p_item_id uuid, p_mutation_id uuid default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_topic text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  v_topic := list_broadcast_topic((select list_id from items where id = p_item_id));

  delete from items where id = p_item_id;

  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'delete_item',
        'mutation_id', p_mutation_id,
        'item_id', p_item_id
      ),
      'mutation',
      v_topic,
      true
    );
  end if;
end;
$$;

-- trip_messages is explicitly part of the store's boundary
-- (decisions/store-boundary.md). Topic mirrors the anchor: an item-anchored
-- message narrows to that item's list scope (personal lists narrow threads
-- too, per 0070's trip_messages SELECT policy); an ask- or meal-anchored
-- message has no personal-list concept, so it's always trip-wide.
create or replace function public.post_message(
  p_trip_id uuid,
  p_body text,
  p_item_id uuid,
  p_ask_id uuid,
  p_meal_id uuid,
  p_mutation_id uuid default null
)
returns trip_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member_id uuid;
  v_anchor_trip uuid;
  v_body text := btrim(coalesce(p_body, ''));
  v_message trip_messages;
  v_topic text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  select id into v_member_id from trip_members
    where trip_id = p_trip_id and user_id = v_uid;
  if v_member_id is null then raise exception 'not a trip member'; end if;

  if v_body = '' then raise exception 'say something first'; end if;

  if (p_item_id is not null)::int
     + (p_ask_id is not null)::int
     + (p_meal_id is not null)::int > 1 then
    raise exception 'a message hangs off one thing, not several';
  end if;

  -- Every anchor must belong to this trip.
  if p_item_id is not null then
    select l.trip_id into v_anchor_trip
      from items i join lists l on l.id = i.list_id
      where i.id = p_item_id;
  elsif p_ask_id is not null then
    select trip_id into v_anchor_trip from trip_asks where id = p_ask_id;
  elsif p_meal_id is not null then
    select trip_id into v_anchor_trip from meals where id = p_meal_id;
  end if;

  if (p_item_id is not null or p_ask_id is not null or p_meal_id is not null)
     and (v_anchor_trip is null or v_anchor_trip <> p_trip_id) then
    raise exception 'that is not on this trip';
  end if;

  insert into trip_messages (trip_id, author_member_id, body, item_id, ask_id, meal_id)
  values (p_trip_id, v_member_id, left(v_body, 2000), p_item_id, p_ask_id, p_meal_id)
  returning * into v_message;

  if p_item_id is not null then
    v_topic := list_broadcast_topic((select list_id from items where id = p_item_id));
  else
    v_topic := 'trip:' || p_trip_id::text;
  end if;

  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'post_message',
        'mutation_id', p_mutation_id,
        'message', to_jsonb(v_message)
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return v_message;
end;
$$;
