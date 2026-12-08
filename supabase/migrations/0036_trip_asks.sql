-- ---------------------------------------------------------------------------
-- Group asks & offers: "Anyone got a spare sleeping bag?" / "We've got a spare
-- gazebo" / "Room in our car from Bristol" — the sofa conversation that
-- happens before a trip and never makes it into the plan.
--
-- The app already models "I have a spare OF THIS ITEM" (item_claims.kind =
-- 'offer', answered by accept_offer) and "we need X, nobody's bringing it" (an
-- unclaimed item). What was missing is the FREE-STANDING version: a request or
-- offer that exists before anything is on a list.
--
-- One primitive, a direction (want/spare) and a kind (thing/capacity),
-- mirroring the commitment/offer duality already in the codebase. Every ask is
-- a structured, resolvable object — never a message with replies — which is
-- what keeps this packing software and not a chat board.
--
-- Resolution closes the loop back into the existing model: a THING resolves by
-- creating a real items row + an 'assigned' claim, so a want becomes a
-- commitment on someone's bag. CAPACITY (car/tent/lift) can't become a packing
-- item, so it resolves to "sorted by X" only — deliberately the strictest,
-- most structured shape.
--
-- Writes are RPC-only (enforced since 0027); see 0002 for the auth.uid()/ECC
-- reasoning. SELECT is trip-wide, matching every other table.
-- ---------------------------------------------------------------------------

create type ask_direction as enum ('want', 'spare');
create type ask_kind as enum ('thing', 'capacity');
create type ask_status as enum ('open', 'sorted', 'closed');

create table trip_asks (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  -- who posted it; their asks go with them if they leave the trip
  posted_by uuid not null references trip_members (id) on delete cascade,
  direction ask_direction not null,
  kind ask_kind not null default 'thing',
  title text not null,
  quantity integer, -- things only; null for capacity
  note text,
  status ask_status not null default 'open',
  -- who sorted it, and (for a thing) the item it dropped onto a list as
  resolved_by uuid references trip_members (id) on delete set null,
  resolved_item_id uuid references items (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index trip_asks_trip_id_idx on trip_asks (trip_id);

alter table trip_asks enable row level security;

create policy "trip members can view asks" on trip_asks
  for select using (is_trip_member(trip_id));

-- ---------------------------------------------------------------------------
-- post_ask — poster is the caller's own member row.
-- ---------------------------------------------------------------------------

create or replace function public.post_ask(
  p_trip_id uuid,
  p_direction text,
  p_kind text,
  p_title text,
  p_quantity integer,
  p_note text
) returns trip_asks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member_id uuid;
  v_ask trip_asks;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  select id into v_member_id from trip_members where trip_id = p_trip_id and user_id = v_uid;
  if v_member_id is null then raise exception 'not a trip member'; end if;

  insert into trip_asks (trip_id, posted_by, direction, kind, title, quantity, note)
  values (
    p_trip_id,
    v_member_id,
    p_direction::ask_direction,
    coalesce(p_kind, 'thing')::ask_kind,
    p_title,
    -- a capacity ask has no quantity
    case when coalesce(p_kind, 'thing') = 'capacity' then null else p_quantity end,
    nullif(p_note, '')
  )
  returning * into v_ask;

  return v_ask;
end;
$$;
grant execute on function public.post_ask(uuid, text, text, text, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- close_ask — the poster withdraws it (also the "nobody's got one" dead end,
-- where the caller has just added the thing to a list to bring themselves).
-- ---------------------------------------------------------------------------

create or replace function public.close_ask(p_ask_id uuid) returns trip_asks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_posted_by uuid;
  v_member_id uuid;
  v_ask trip_asks;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select trip_id, posted_by into v_trip_id, v_posted_by from trip_asks where id = p_ask_id;
  if v_trip_id is null then raise exception 'ask not found'; end if;
  if not is_trip_member(v_trip_id) then raise exception 'not a trip member'; end if;

  select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
  if v_member_id is null or v_member_id <> v_posted_by then raise exception 'not your ask'; end if;

  update trip_asks set status = 'closed' where id = p_ask_id returning * into v_ask;
  return v_ask;
end;
$$;
grant execute on function public.close_ask(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- resolve_ask — the load-bearing one. Someone answers an open ask.
--
--   want  → the caller has one and will bring it (caller is the bringer)
--   spare → the caller takes the poster up on it (poster is the bringer)
--
-- For a THING this creates an item + an 'assigned' claim on the bringer. Both
-- directions therefore write a claim ON SOMEONE'S BEHALF, which can_write_list
-- only permits on a whole-group list — so p_list_id MUST be whole-group
-- (subgroup_id is null). We re-check that here rather than trust the client;
-- pointing this at a household list would be a cross-household write hole.
--
-- For CAPACITY there is no item — it just resolves to "sorted by X".
-- ---------------------------------------------------------------------------

create or replace function public.resolve_ask(p_ask_id uuid, p_list_id uuid) returns trip_asks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ask trip_asks;
  v_member_id uuid;
  v_bringer uuid;
  v_list_trip uuid;
  v_list_subgroup uuid;
  v_qty integer;
  v_sort integer;
  v_item_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_ask from trip_asks where id = p_ask_id;
  if v_ask.id is null then raise exception 'ask not found'; end if;
  if not is_trip_member(v_ask.trip_id) then raise exception 'not a trip member'; end if;
  if v_ask.status <> 'open' then raise exception 'ask is not open'; end if;

  select id into v_member_id from trip_members where trip_id = v_ask.trip_id and user_id = v_uid;
  if v_member_id is null then raise exception 'not a trip member'; end if;

  -- who ends up bringing it
  if v_ask.direction = 'want' then
    v_bringer := v_member_id;
  else
    v_bringer := v_ask.posted_by;
  end if;

  if v_ask.kind = 'thing' then
    select trip_id, subgroup_id into v_list_trip, v_list_subgroup from lists where id = p_list_id;
    if v_list_trip is null or v_list_trip <> v_ask.trip_id then
      raise exception 'list not in this trip';
    end if;
    if v_list_subgroup is not null then
      raise exception 'ask can only be sorted onto a whole-group list';
    end if;

    v_qty := coalesce(v_ask.quantity, 1);
    select coalesce(max(sort_order), 0) + 1 into v_sort from items where list_id = p_list_id;

    insert into items (list_id, name, quantity_needed, created_by, sort_order)
    values (p_list_id, v_ask.title, v_qty, v_member_id, v_sort)
    returning id into v_item_id;

    insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
    values (v_item_id, v_bringer, v_qty, 'assigned');

    update items set status = 'claimed' where id = v_item_id;
  end if;

  update trip_asks set
    status = 'sorted',
    resolved_by = v_member_id,
    resolved_item_id = v_item_id,
    resolved_at = now()
  where id = p_ask_id
  returning * into v_ask;

  return v_ask;
end;
$$;
grant execute on function public.resolve_ask(uuid, uuid) to authenticated;
