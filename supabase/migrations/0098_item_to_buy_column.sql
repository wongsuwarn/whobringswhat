-- Captain decision (D1, data/wpt-item-status-progression-redesign/report.md
-- §5.3/§6): `need_to_buy` stops being a value of `items.status` and becomes
-- `items.to_buy boolean` — an orthogonal flag, same family as `charge_state`/
-- `pack_last` (both already documented as independent of `status` — a torch
-- can be packed and flat). The report's cheaper option (a) would have kept
-- "to buy" as a UI-only chip layered on the existing enum, which cannot
-- represent "claimed AND still needs buying" since a single enum value can
-- only ever be one thing; the captain chose (b) specifically to make that
-- combination representable.
--
-- Like `pack_last`, `to_buy` is never cleared automatically by a status
-- write (not even by marking something packed) — it's a fact about how the
-- item is obtained, independent of whether it's since been packed. Readers
-- that only care while it's still actionable filter it at read time
-- (`i.to_buy && i.status !== 'packed'`), not by mutating the flag.
--
-- `need_to_buy` stays a legal `item_status` enum label (Postgres has no
-- cheap `DROP VALUE`, and this project's linked Supabase instance is shared
-- with whatever `main` has deployed right now — `main`'s item sheet still
-- writes `need_to_buy` until this branch merges, so removing the label or
-- adding a CHECK constraint against it would break that traffic mid-flight).
-- `claim_item`/`accept_offer`/`unclaim_item`/`set_item_status` are
-- deliberately untouched: none of them are named in the report's D1 cost
-- line or the ship task's call-site list, and `claimed` isn't part of this
-- decision — the rail already derives "committed" from `item_claims`, not
-- from the enum (report §3).

alter table items add column to_buy boolean not null default false;

-- Backfill: every existing 'need_to_buy' row becomes an ordinary
-- committed/uncommitted item with the new flag set. Order matters — the
-- flag copy runs first, while 'need_to_buy' rows can still be matched by
-- status; the status rewrite runs second, keyed off the same now-stale
-- condition. An item counts as committed post-backfill if it already has an
-- assigned claim (pack-implies-claim already guaranteed this for anything
-- written through set_item_status; a few demo-seed rows insert
-- 'need_to_buy' with no claim at all, and correctly land as 'unclaimed').
update items set to_buy = true where status = 'need_to_buy';

update items set status = case
    when exists (
      select 1 from item_claims c
      where c.item_id = items.id and c.kind = 'assigned'
    ) then 'claimed'::item_status
    else 'unclaimed'::item_status
  end
where status = 'need_to_buy';

-- ---------------------------------------------------------------------------
-- New Tier-1 RPC, same shape as set_pack_last/set_charge_state: a plain
-- boolean flip, broadcast, jsonb {item} return. No pack-implies-claim side
-- effect — to_buy is independent of commitment state by design (D1), unlike
-- the old need_to_buy status value it replaces.
-- ---------------------------------------------------------------------------

create or replace function public.set_item_to_buy(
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

  update items set to_buy = coalesce(p_value, false)
  where id = p_item_id
  returning * into v_item;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'set_item_to_buy',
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

grant execute on function public.set_item_to_buy(uuid, boolean, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- bulk_update_items: a new 'to_buy' action, replacing the bulk bar's old
-- "status:need_to_buy" button. Full re-paste (0047's body plus one branch) —
-- same signature, so `create or replace` still replaces in place.
-- ---------------------------------------------------------------------------

create or replace function public.bulk_update_items(
  p_item_ids uuid[],
  p_action text,
  p_value text default null
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  v_list_ids uuid[];
  v_list_id uuid;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_item_ids is null or array_length(p_item_ids, 1) is null then return 0; end if;
  if array_length(p_item_ids, 1) > 500 then
    raise exception 'too many items in one edit (max 500)';
  end if;

  -- Every affected list must be writable — one unauthorized item fails the
  -- whole batch rather than silently applying a partial edit.
  select array_agg(distinct list_id) into v_list_ids
  from items where id = any(p_item_ids);

  foreach v_list_id in array coalesce(v_list_ids, array[]::uuid[]) loop
    if not can_write_list(v_list_id) then raise exception 'not authorized'; end if;
  end loop;

  if p_action = 'status' then
    update items set status = p_value::item_status where id = any(p_item_ids);
  elsif p_action = 'to_buy' then
    update items set to_buy = (p_value = 'true') where id = any(p_item_ids);
  elsif p_action = 'category' then
    -- The bulk-edit UI only ever operates within one list at a time, so the
    -- first affected list's trip is the right (and only) trip to resolve
    -- casing against.
    select trip_id into v_trip_id from lists where id = v_list_ids[1];
    update items set category = resolve_category_casing(v_trip_id, p_value)
    where id = any(p_item_ids);
  elsif p_action = 'pack_last' then
    update items set pack_last = (p_value = 'true') where id = any(p_item_ids);
  elsif p_action = 'charge' then
    update items set charge_state = nullif(p_value, '')::charge_state
    where id = any(p_item_ids);
  elsif p_action = 'for_member' then
    update items set for_member_id = nullif(p_value, '')::uuid
    where id = any(p_item_ids);
  elsif p_action = 'delete' then
    delete from items where id = any(p_item_ids);
  else
    raise exception 'unknown bulk action: %', p_action;
  end if;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- import_items: a pasted "buy"/"to buy"/"shop" status word now sets to_buy
-- instead of the retired need_to_buy status value. Full re-paste (0047's
-- body plus reading p_rows->>'to_buy').
-- ---------------------------------------------------------------------------

create or replace function public.import_items(
  p_list_id uuid,
  p_rows jsonb
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_name text;
  v_status text;
  v_count integer := 0;
  v_sort integer;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be an array'; end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'too many rows in one import (max 500)';
  end if;

  select trip_id into v_trip_id from lists where id = p_list_id;
  select coalesce(max(sort_order), 0) into v_sort from items where list_id = p_list_id;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_name := trim(coalesce(v_row->>'name', ''));
    v_status := coalesce(nullif(trim(coalesce(v_row->>'status', '')), ''), 'unclaimed');

    if v_name <> '' then
      v_sort := v_sort + 1;
      insert into items (
        list_id, name, category, notes, status, pack_last, quantity_needed, sort_order, to_buy
      )
      values (
        p_list_id,
        v_name,
        resolve_category_casing(v_trip_id, v_row->>'category'),
        nullif(trim(coalesce(v_row->>'notes', '')), ''),
        v_status::item_status,
        coalesce((v_row->>'pack_last')::boolean, false),
        greatest(coalesce((v_row->>'quantity')::integer, 1), 1),
        v_sort,
        coalesce((v_row->>'to_buy')::boolean, false)
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- items_visible: append to_buy at the end, same "appending columns keeps
-- this a plain create-or-replace" pattern 0088 established for
-- borrowed_from/borrowed_returned_at.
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
  i.borrowed_from, i.borrowed_returned_at, i.to_buy
from items i
where exists (
  select 1 from lists l
  where l.id = i.list_id
    and is_trip_member(l.trip_id)
    and list_owner_visible(l.owner_member_id)
);

grant select on public.items_visible to authenticated;

-- ---------------------------------------------------------------------------
-- Demo seed data: the sample trip/event's two "still needs buying" filler
-- items (Marshmallows, Charcoal) move off the retired need_to_buy status
-- value so a *newly created* sample trip/event renders correctly under the
-- new model too, not just already-seeded ones (which the backfill above
-- already fixed). Full re-paste of both functions (same pattern 0089 itself
-- used) — only these two item inserts and their adjacent comments change.
-- ---------------------------------------------------------------------------

create or replace function public.create_demo_trip()
returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip trips;
  v_you uuid; v_nadia uuid; v_sophie uuid; v_callum uuid; v_milo uuid;
  v_freya uuid; v_oliver uuid; v_maya uuid; v_declan uuid;
  v_group uuid; v_ours uuid; v_theirs uuid; v_kit3 uuid; v_kit4 uuid; v_shop uuid;
  v_hh_you uuid; v_hh_them uuid; v_hh3 uuid; v_hh4 uuid;
  v_item uuid;
  v_tent uuid; v_bags uuid; v_ask uuid;
  v_start date := current_date + 21;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_trip from trips t
  where t.is_demo and t.kind = 'trip'
    and exists (select 1 from trip_members m where m.trip_id = t.id and m.user_id = v_uid)
  limit 1;
  if found then return v_trip; end if;

  insert into trips (name, type, location, postcode, start_date, end_date, date_precision,
                     created_by, is_demo)
  values ('Lake District camping', 'camping', 'Lake District', 'LA22 9PZ',
          v_start, v_start + 3, 'day', v_uid, true)
  returning * into v_trip;

  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'You & Nadia')
    returning id into v_hh_you;
  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'Sophie & Callum')
    returning id into v_hh_them;
  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'Freya & Oliver')
    returning id into v_hh3;
  insert into trip_subgroups (trip_id, name) values (v_trip.id, 'Maya & Declan')
    returning id into v_hh4;

  insert into trip_members (trip_id, subgroup_id, user_id, display_name, role)
    values (v_trip.id, v_hh_you, v_uid, 'You', 'owner') returning id into v_you;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_you, 'Nadia') returning id into v_nadia;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_them, 'Sophie') returning id into v_sophie;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh_them, 'Callum') returning id into v_callum;
  insert into trip_members (trip_id, subgroup_id, display_name, is_dependent)
    values (v_trip.id, v_hh_you, 'Milo', true) returning id into v_milo;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh3, 'Freya') returning id into v_freya;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh3, 'Oliver') returning id into v_oliver;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh4, 'Maya') returning id into v_maya;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_trip.id, v_hh4, 'Declan') returning id into v_declan;

  insert into dietary_tags (trip_member_id, tag) values (v_sophie, 'vegetarian');

  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Group kit', 'packing', 0) returning id into v_group;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Our packing', 'packing', 1, v_hh_you) returning id into v_ours;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Sophie & Callum''s kit', 'packing', 2, v_hh_them) returning id into v_theirs;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Freya & Oliver''s kit', 'packing', 3, v_hh3) returning id into v_kit3;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_trip.id, 'Maya & Declan''s kit', 'packing', 4, v_hh4) returning id into v_kit4;
  insert into lists (trip_id, name, kind, sort_order) values
    (v_trip.id, 'Food shopping', 'shopping', 5) returning id into v_shop;

  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_nadia, 'assigned');
  v_tent := v_item;

  -- Already claimed by you, and by now it's actually packed.
  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Camping stove', 'Camp', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- Was a bare unclaimed filler item; give it a claimant and pack it, so the
  -- sample's one deliberately-unclaimed item is Sophie's walking boots below.
  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Mallet', 'Camp', 'packed', 3) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_oliver, 'assigned');

  insert into items (list_id, name, category, status, charge_state, sort_order)
    values (v_group, 'Lantern', 'Camp', 'claimed', 'needs_charge', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, quantity_needed, notes, status, sort_order)
    values (v_group, 'Spare sleeping bags', 'Sleeping', 3,
            'For whoever forgets theirs', 'claimed', 5) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
    values (v_item, v_sophie, 1, 'assigned'), (v_item, v_you, 1, 'assigned');
  v_bags := v_item;

  insert into items (list_id, name, category, sort_order)
    values (v_group, 'Portable charger', 'Camp', 6) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_callum, 'offer');

  insert into items (list_id, name, category, status, sort_order)
    values (v_group, 'Projector + screen', 'Fun', 'not_needed', 7);

  -- Your household's things, claimed by you — which is what puts the two
  -- pack_last items into the grab-on-the-way-out pile on Packing up.
  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Toothbrushes', 'Toiletries', 'claimed', true, 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Ice packs from the freezer', 'Kitchen', 'claimed', true, 2)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, for_member_id, sort_order)
    values (v_ours, 'Milo''s nappies', 'Kids', 'packed', v_milo, 3)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, sort_order)
    values (v_ours, 'Duvet and pillows', 'Sleeping', 'packed', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_nadia, 'assigned');

  -- Kept: Sophie's walking boots is now the sample's one plain "unclaimed,
  -- needs someone" item, seen from another household's sealed list.
  --
  -- Every packed item below gets an explicit claim, not just a status —
  -- "packing implies claiming" (see AGENTS.md) is how the real app always
  -- gets here, and items_visible's per-viewer packed/claimed masking (0081)
  -- means a packed item with no claim at all is read back as an unresolved
  -- gap for the signed-in viewer (item_claims has nothing to count as
  -- committed), regardless of its stored status. A bare status flip without
  -- a claim would look "resolved" in this file and still show "needs
  -- someone" in the app.
  insert into items (list_id, name, category, status, sort_order)
    values (v_theirs, 'Their tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_sophie, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_theirs, 'Sophie''s walking boots', 'Clothing', 'unclaimed', 2);

  -- The two new households: visible trip-wide, sealed to everyone but
  -- themselves, same as Sophie & Callum's — a third and fourth household
  -- bringing their own tent is exactly what a bigger group trip looks like.
  -- Both are now fully packed — a bigger trip having two more households
  -- than the pair carrying the sample's open threads shouldn't read as two
  -- more open gaps too.
  insert into items (list_id, name, category, status, sort_order)
    values (v_kit3, 'Their tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_oliver, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_kit3, 'Freya''s head torch', 'Camp', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_freya, 'assigned');

  insert into items (list_id, name, category, status, sort_order)
    values (v_kit4, 'Their tent', 'Camp', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_declan, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_kit4, 'Maya''s cool box', 'Kitchen', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_maya, 'assigned');

  -- Marshmallows stays flagged to buy (0098: to_buy is now an orthogonal
  -- boolean, not a status value) — a shopping list realistically still has
  -- something left on it; the gas canister and milk are already bought, by
  -- you, same as the pattern above.
  insert into items (list_id, name, category, status, to_buy, sort_order)
    values (v_shop, 'Marshmallows', 'Food', 'unclaimed', true, 1);
  insert into items (list_id, name, category, status, sort_order)
    values (v_shop, 'Gas canister', 'Camp', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_shop, 'Milk', 'Food', 'packed', 3) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- Two cooked nights, then a last-night pub dinner nobody has to cook —
  -- the meal-out alternative (0040), with a real destination for Directions.
  insert into meals (trip_id, day, slot, name, assigned_to, notes, venue_postcode) values
    (v_trip.id, v_start + 1, 'dinner', 'Campfire chilli', v_sophie,
     'Veggie batch for Sophie', null),
    (v_trip.id, v_start + 2, 'dinner', 'Barbecue', null, null, null),
    (v_trip.id, v_start + 3, 'dinner', 'Pub dinner at The Old Forge', null,
     'Last night — nobody''s cooking', 'LA22 9DU');

  insert into next_time_notes (trip_id, note)
    values (v_trip.id, 'Two lighters isn''t enough — bring four');

  -- The asks board: a want, a spare thing, and a spare seat — all from the
  -- other household, so "You" sees the badge and the answer buttons.
  insert into trip_asks (trip_id, posted_by, direction, kind, title, quantity, note) values
    (v_trip.id, v_sophie, 'want', 'thing', 'A spare cool box', null,
     'Ours packed in last trip'),
    (v_trip.id, v_callum, 'spare', 'thing', 'Spare camping chairs', 2,
     'Two folding ones going spare if anyone needs them'),
    (v_trip.id, v_sophie, 'spare', 'capacity', 'Room in our car', null,
     'Two seats — leaving Friday morning');

  -- Talk, anchored to the thing it's about (0066). Timestamps are explicit
  -- because now() is frozen for the whole transaction — without them every
  -- message would share one instant and a thread would have no order.
  --
  -- The last word in each thread belongs to the OTHER household, so a new
  -- user arrives with the badges already lit and something to answer, the
  -- same reason the asks board seeds its asks from Sophie and Callum.
  select id into v_ask from trip_asks
    where trip_id = v_trip.id and title = 'A spare cool box';

  insert into trip_messages (trip_id, author_member_id, body, item_id, ask_id, created_at) values
    -- The question the app exists to keep: asked of the item, answered on it.
    (v_trip.id, v_sophie, 'Is that the six-berth one? There are seven of us this year.',
     v_tent, null, now() - interval '30 hours'),
    (v_trip.id, v_you, 'It is — Nadia''s bringing the big one, so we''re fine.',
     v_tent, null, now() - interval '28 hours'),
    (v_trip.id, v_sophie, 'Perfect, I''ll leave ours at home then.',
     v_tent, null, now() - interval '3 hours'),

    -- Coverage is descriptive, never prescriptive: the app says "need 3, two
    -- covered" and leaves the argument about whether three is right to people.
    (v_trip.id, v_callum, 'Do we actually need three? Nobody touched the third one last year.',
     v_bags, null, now() - interval '5 hours'),

    -- The reply an ask had nowhere to put: you can't answer this with a button.
    (v_trip.id, v_you, 'How big? There''s a small one in our loft.',
     null, v_ask, now() - interval '20 hours'),
    (v_trip.id, v_sophie, 'Small is fine — it''s only for the drinks.',
     null, v_ask, now() - interval '2 hours'),

    -- Anchored to nothing on a list, because it isn't about anything on one.
    (v_trip.id, v_callum, 'What time is everyone setting off on Friday? We''re aiming for about nine.',
     null, null, now() - interval '6 hours');

  return v_trip;
end;
$$;

grant execute on function public.create_demo_trip() to authenticated;

create or replace function public.create_demo_event()
returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event trips;
  v_you uuid; v_farid uuid; v_nina uuid; v_rohan uuid; v_elsie uuid;
  v_hh_you uuid; v_hh_them uuid;
  v_kit uuid; v_ours uuid; v_theirs uuid; v_food uuid;
  v_item uuid;
  v_chairs uuid; v_ask uuid;
  -- A fortnight out — a barbecue gets arranged closer in than a camping trip.
  v_start date := current_date + 14;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- Idempotent per kind: one sample event at a time, independent of any sample
  -- trip the same user may also hold.
  select * into v_event from trips t
  where t.is_demo and t.kind = 'event'
    and exists (select 1 from trip_members m where m.trip_id = t.id and m.user_id = v_uid)
  limit 1;
  if found then return v_event; end if;

  -- Single day, one date, an afternoon start — an event's whole "when".
  insert into trips (name, type, location, postcode, start_date, end_date, date_precision,
                     start_time, kind, created_by, is_demo)
  values ('Backyard barbecue', 'barbecue', 'the back garden', 'SW11 4NJ',
          v_start, v_start, 'day', '13:00', 'event', v_uid, true)
  returning * into v_event;

  insert into trip_subgroups (trip_id, name) values (v_event.id, 'You & Farid')
    returning id into v_hh_you;
  insert into trip_subgroups (trip_id, name) values (v_event.id, 'Nina & Rohan')
    returning id into v_hh_them;

  insert into trip_members (trip_id, subgroup_id, user_id, display_name, role)
    values (v_event.id, v_hh_you, v_uid, 'You', 'owner') returning id into v_you;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_event.id, v_hh_you, 'Farid') returning id into v_farid;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_event.id, v_hh_them, 'Nina') returning id into v_nina;
  insert into trip_members (trip_id, subgroup_id, display_name)
    values (v_event.id, v_hh_them, 'Rohan') returning id into v_rohan;
  insert into trip_members (trip_id, subgroup_id, display_name, is_dependent)
    values (v_event.id, v_hh_you, 'Elsie', true) returning id into v_elsie;

  insert into dietary_tags (trip_member_id, tag) values (v_nina, 'vegetarian');

  insert into lists (trip_id, name, kind, sort_order) values
    (v_event.id, 'Kit for everyone', 'packing', 0) returning id into v_kit;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_event.id, 'Our bit', 'packing', 1, v_hh_you) returning id into v_ours;
  insert into lists (trip_id, name, kind, sort_order, subgroup_id) values
    (v_event.id, 'Nina & Rohan''s bit', 'packing', 2, v_hh_them) returning id into v_theirs;
  insert into lists (trip_id, name, kind, sort_order) values
    (v_event.id, 'Food & drink', 'shopping', 3) returning id into v_food;

  -- Kit for everyone: one of each covers the whole garden. This list carries
  -- most of the coordination — a commitment, a gap, a split and an offer.
  insert into items (list_id, name, category, status, sort_order)
    values (v_kit, 'Disposable BBQ', 'BBQ', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_farid, 'assigned');

  -- Nobody's said they'll bring it → "Needs someone" — the sample's one
  -- plain unclaimed item.
  insert into items (list_id, name, category, sort_order)
    values (v_kit, 'Tongs & spatula', 'BBQ', 2);

  -- Need six, four committed → the segmented meter and "2 more needed".
  insert into items (list_id, name, category, quantity_needed, notes, status, sort_order)
    values (v_kit, 'Folding chairs', 'Seating', 6,
            'For everyone who hasn''t got one', 'claimed', 3) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
    values (v_item, v_nina, 2, 'assigned'), (v_item, v_you, 2, 'assigned');
  v_chairs := v_item;

  -- Yours, and flat → the plug-in pile on Packing up (no "tonight" — it's today).
  insert into items (list_id, name, category, status, charge_state, sort_order)
    values (v_kit, 'Bluetooth speaker', 'Fun', 'claimed', 'needs_charge', 4)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- An offer nobody's answered: dashed, and it doesn't close a gap.
  insert into items (list_id, name, category, notes, sort_order)
    values (v_kit, 'Gazebo', 'Shelter', 'In case it rains', 5) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_rohan, 'offer');

  insert into items (list_id, name, category, status, sort_order)
    values (v_kit, 'Fairy lights', 'Fun', 'not_needed', 6);

  -- Your household's things, claimed by you — the two pack_last items become
  -- the grab-on-the-way-out pile ("grab as you head out", no night before).
  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Ice from the freezer', 'Drinks', 'claimed', true, 1)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, pack_last, sort_order)
    values (v_ours, 'Salad from the fridge', 'Food', 'claimed', true, 2)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- A child's things: whose stuff it is (Elsie's) is a different question from
  -- who's bringing it (you) — so it's for_member Elsie, claimed by you.
  insert into items (list_id, name, category, status, for_member_id, sort_order)
    values (v_ours, 'Elsie''s sun cream', 'Kids', 'packed', v_elsie, 3)
    returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  insert into items (list_id, name, category, status, sort_order)
    values (v_ours, 'Picnic blanket', 'Comfort', 'packed', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_farid, 'assigned');

  -- Theirs: visible, sealed. Both are packed — the trip's counterpart kept
  -- its one deliberate "needs someone" gap on Tongs & spatula above, so this
  -- read-only household doesn't need a second one. Each gets an explicit
  -- claim, same reasoning as the trip's rebalance above: a packed item with
  -- no claim at all reads back as an unresolved gap for the signed-in
  -- viewer once items_visible's per-viewer masking (0081) is in play.
  insert into items (list_id, name, category, status, sort_order)
    values (v_theirs, 'Their garden chairs', 'Seating', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_rohan, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_theirs, 'Nina''s coleslaw', 'Food', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_nina, 'assigned');

  -- Charcoal is still flagged to buy (0098) — realistic for a shopping list
  -- this close to the day; buns, halloumi and lemonade are already sorted,
  -- by you, so they read as truly packed rather than a phantom gap.
  insert into items (list_id, name, category, status, sort_order)
    values (v_food, 'Burger buns', 'Food', 'packed', 1) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');
  insert into items (list_id, name, category, status, sort_order)
    values (v_food, 'Halloumi', 'Food', 'packed', 2) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');
  insert into items (list_id, name, category, status, to_buy, sort_order)
    values (v_food, 'Charcoal', 'BBQ', 'unclaimed', true, 3);
  insert into items (list_id, name, category, status, sort_order)
    values (v_food, 'Lemonade', 'Drinks', 'packed', 4) returning id into v_item;
  insert into item_claims (item_id, trip_member_id, kind) values (v_item, v_you, 'assigned');

  -- One meal cooked (Nina's, veggie), one with nobody on it yet → "Who's
  -- cooking?". Single day, so meals don't group by date.
  insert into meals (trip_id, day, slot, name, assigned_to, notes) values
    (v_event.id, v_start, 'lunch', 'Burgers & halloumi', v_nina,
     'Halloumi batch — Nina''s veggie'),
    (v_event.id, v_start, null, 'Pudding', null, 'Someone bring something sweet?');

  insert into next_time_notes (trip_id, note)
    values (v_event.id, 'More ice than you think — it always runs out');

  -- The asks board, barbecue-sized: a want, a spare thing, and a spare seat,
  -- all from the other household so "You" meets the badge and the buttons.
  insert into trip_asks (trip_id, posted_by, direction, kind, title, quantity, note) values
    (v_event.id, v_nina, 'want', 'thing', 'A spare cool bag', null,
     'Ours has sprung a leak'),
    (v_event.id, v_rohan, 'spare', 'thing', 'A spare parasol', null,
     'We''ve one going spare if it''s sunny'),
    (v_event.id, v_nina, 'spare', 'capacity', 'Room in our car', null,
     'Two spare seats — leaving about 12');

  -- The same beats as the trip, transposed to one afternoon. See 0066.
  select id into v_ask from trip_asks
    where trip_id = v_event.id and title = 'A spare parasol';

  insert into trip_messages (trip_id, author_member_id, body, item_id, ask_id, created_at) values
    (v_event.id, v_nina, 'Do the garden benches count? That would be four of the six.',
     v_chairs, null, now() - interval '20 hours'),
    (v_event.id, v_you, 'Good shout — I''ll bring both benches out.',
     v_chairs, null, now() - interval '19 hours'),
    (v_event.id, v_nina, 'Brilliant. I''ll still bring two chairs just in case.',
     v_chairs, null, now() - interval '2 hours'),

    (v_event.id, v_you, 'Is it the big one? Our table is quite wide.',
     null, v_ask, now() - interval '5 hours'),
    (v_event.id, v_rohan, 'It''s the big cream one, that''ll cover it.',
     null, v_ask, now() - interval '3 hours'),

    (v_event.id, v_nina, 'It says one o''clock — happy to come earlier and help set up.',
     null, null, now() - interval '7 hours');

  return v_event;
end;
$$;

grant execute on function public.create_demo_event() to authenticated;
