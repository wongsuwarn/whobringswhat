-- Companion to 0113: clone_trip now carries last year's commitments forward
-- as provisional claims, and confirm_provisional_claim lets the claim's own
-- member turn one back into an ordinary commitment.
--
-- clone_trip gains an `_item_map` temp table (old_id/new_id), the same shape
-- as its existing `_sg_map`/`_member_map`/`_list_map` — the prior version
-- re-inserted `items` via a plain `select` with no id capture, so there was
-- no way to know which new item a carried claim belongs to. Only `kind =
-- 'assigned'` claims (real commitments) are carried; an `offer` ("I have a
-- spare") is never a commitment to begin with and must never be carried
-- over. A claim whose `trip_member_id` has no row in `_member_map` is
-- skipped by the inner join — shouldn't happen, since clone copies every
-- member, but defensive regardless.
--
-- A cloned item that picks up a provisional claim also moves from
-- `unclaimed` to `claimed` status, mirroring `claim_item`'s own "claiming an
-- unclaimed item flips its status" behavior — the item genuinely does have a
-- claim now, just an unconfirmed one; coverage math (itemHasGap/isFullyCovered,
-- src/lib/items.ts) is what actually keeps it reading as an open gap until
-- reconfirmed, not the status column.
create or replace function public.clone_trip(
  p_trip_id uuid,
  p_name text,
  p_start_date date default null,
  p_end_date date default null,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_src trips;
  v_trip trips;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name is required'; end if;

  select * into v_src from trips where id = p_trip_id;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto, kind, postcode
  )
  values (
    trim(p_name), v_src.type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    coalesce(nullif(trim(coalesce(p_location, '')), ''), v_src.location),
    coalesce(p_name_is_auto, false),
    v_src.kind,
    v_src.postcode
  )
  returning * into v_trip;

  create temporary table _sg_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _sg_map (old_id, new_id)
  select id, gen_random_uuid() from trip_subgroups where trip_id = p_trip_id;

  insert into trip_subgroups (id, trip_id, name)
  select m.new_id, v_trip.id, sg.name
  from trip_subgroups sg join _sg_map m on m.old_id = sg.id
  where sg.trip_id = p_trip_id;

  create temporary table _member_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _member_map (old_id, new_id)
  select id, gen_random_uuid() from trip_members where trip_id = p_trip_id;

  insert into trip_members (
    id, trip_id, subgroup_id, user_id, display_name, role, is_dependent,
    person_key, avatar_color, anonymize_name
  )
  select mm.new_id,
         v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end,
         tm.is_dependent,
         tm.person_key,
         tm.avatar_color,
         tm.anonymize_name
  from trip_members tm join _member_map mm on mm.old_id = tm.id
  where tm.trip_id = p_trip_id;

  create temporary table _list_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _list_map (old_id, new_id)
  select id, gen_random_uuid() from lists where trip_id = p_trip_id;

  insert into lists (id, trip_id, name, kind, sort_order, subgroup_id, owner_member_id, forked_from_template_id)
  select m.new_id, v_trip.id, l.name, l.kind, l.sort_order,
         (select new_id from _sg_map where old_id = l.subgroup_id),
         (select new_id from _member_map where old_id = l.owner_member_id),
         l.forked_from_template_id
  from lists l join _list_map m on m.old_id = l.id
  where l.trip_id = p_trip_id;

  create temporary table _item_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _item_map (old_id, new_id)
  select i.id, gen_random_uuid()
  from items i join _list_map m on m.old_id = i.list_id;

  insert into items (
    id, list_id, name, category, quantity_needed, notes, status, charge_state,
    pack_last, sort_order, for_member_id, is_gear
  )
  select im.new_id, m.new_id, i.name, i.category, i.quantity_needed, i.notes,
         'unclaimed',
         case when i.charge_state is not null then 'needs_charge'::charge_state end,
         i.pack_last,
         i.sort_order,
         (select new_id from _member_map where old_id = i.for_member_id),
         i.is_gear
  from items i
  join _list_map m on m.old_id = i.list_id
  join _item_map im on im.old_id = i.id;

  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind, provisional)
  select im.new_id, mm.new_id, c.quantity_claimed, 'assigned', true
  from item_claims c
  join _item_map im on im.old_id = c.item_id
  join _member_map mm on mm.old_id = c.trip_member_id
  where c.kind = 'assigned';

  update items i
  set status = 'claimed'
  from item_claims c
  where c.item_id = i.id and c.provisional = true and i.status = 'unclaimed';

  insert into next_time_notes (trip_id, note)
  select v_trip.id, note from next_time_notes
  where trip_id = p_trip_id and done = false;

  return v_trip;
end;
$$;

-- Lets the claim's own member turn a carried-over provisional claim back
-- into an ordinary commitment. Ownership check mirrors convert_claim_kind's
-- (0110): only the trip member who holds the claim, resolved via
-- trip_members.user_id = auth.uid(), may confirm it. Withdrawing a
-- provisional claim needs no new RPC — it's still a real item_claims row,
-- so the existing unclaim_item handles it unchanged.
create or replace function public.confirm_provisional_claim(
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
  v_item items;
  v_topic text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select c.* into v_claim
  from item_claims c
  join trip_members m on m.id = c.trip_member_id
  where c.id = p_claim_id and m.user_id = v_uid;

  if v_claim.id is null then raise exception 'not your claim'; end if;

  if not can_write_list((select list_id from items where id = v_claim.item_id)) then
    raise exception 'not authorized';
  end if;

  update item_claims
  set provisional = false
  where id = p_claim_id
  returning * into v_claim;

  select * into v_item from items where id = v_claim.item_id;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'confirm_provisional_claim',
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

grant execute on function public.confirm_provisional_claim(uuid, uuid) to authenticated;
