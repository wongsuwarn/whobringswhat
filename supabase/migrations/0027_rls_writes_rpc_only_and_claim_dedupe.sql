-- Three pre-launch hardening fixes, one theme: make the database enforce what
-- the app already promises.
--
-- 1) Drop the direct-table WRITE policies. Every legitimate write goes through
--    a security-definer RPC that checks can_write_list() / ownership; the
--    0001-era `for all using (is_trip_member(...))` policies were broader than
--    that (trip membership only, no household scoping). Today they are
--    unexploitable only because of the ECC-JWT bug documented in 0002 —
--    auth.uid() reads as null during direct-table write RLS eval, so they fail
--    closed. The moment Supabase fixes that bug, a member of household A could
--    PATCH household B's items over PostgREST with the public anon key.
--    Household isolation must not depend on an upstream bug staying unfixed.
--    SELECT policies stay: trip-wide read visibility is the product's intent.
--
-- 2) Invite links become rotatable. share_token was the sole, permanent
--    capability for a trip — a link pasted into a group chat granted roster
--    preview and join access forever, with no way to cut it off short of
--    deleting the trip. Owners can now reset it. Also gives share_token the
--    unique index the join/preview hot path always deserved (both lookups
--    were sequential scans).
--
-- 3) Claims become idempotent. Nothing stopped two claim rows landing for the
--    same person on the same item — a double-tap on "I'll bring it", or the
--    offline queue replaying a tick, over-counted coverage ("need 3, covered
--    4" from one person). A (item_id, trip_member_id, kind) unique constraint
--    plus on-conflict merges make the write mean what the tap meant. `kind`
--    is part of the key on purpose: a commitment and a spare on offer are two
--    different statements and may coexist for one person on one item.

-- ---------------------------------------------------------------------------
-- 1) Writes are RPC-only: drop the direct-write policies, keep SELECT.
-- ---------------------------------------------------------------------------

drop policy "trip members can manage subgroups" on trip_subgroups;
drop policy "trip members can manage lists" on lists;
drop policy "trip members can manage items" on items;
drop policy "trip members can manage claims" on item_claims;
drop policy "trip members can manage meals" on meals;
drop policy "trip members can manage dietary tags" on dietary_tags;

-- 0002's "members can add themselves to a trip" allowed any authenticated
-- user to INSERT themselves into ANY trip by id — bypassing the invite token
-- entirely. Joining goes through join_trip_via_token, which checks the token.
drop policy "members can add themselves to a trip" on trip_members;

-- Trips are created via create_trip (security definer); the direct INSERT
-- policy is a leftover from before the RPC layer existed.
drop policy "trip creator can insert trips" on trips;

-- Deliberately kept: the owner-scoped `for all` policies on list_templates /
-- template_items ("owners can manage their templates"). They are already
-- scoped to auth.uid() — no cross-user surface — and starter templates
-- (owner_user_id is null) are unwritable under them.

-- ---------------------------------------------------------------------------
-- 2) Invite-link rotation + index.
-- ---------------------------------------------------------------------------

create unique index trips_share_token_key on trips (share_token);

-- Owner-only, same bar as delete_trip: resetting the link locks out everyone
-- who holds the old one, which is exactly the point, and exactly why it isn't
-- a thing any member can do.
create function public.rotate_share_token(p_trip_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_token uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from trip_members
    where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'only the trip owner can reset the invite link';
  end if;

  update trips set share_token = gen_random_uuid()
  where id = p_trip_id
  returning share_token into v_token;

  return v_token;
end;
$$;

grant execute on function public.rotate_share_token(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) One claim per (item, member, kind).
-- ---------------------------------------------------------------------------

-- Fold any existing duplicates into their earliest row first (largest
-- quantity wins — duplicates are repeated taps, not separate promises).
update item_claims c
set quantity_claimed = agg.max_q
from (
  select (array_agg(id order by created_at, id))[1] as keep_id,
         max(quantity_claimed) as max_q
  from item_claims
  group by item_id, trip_member_id, kind
  having count(*) > 1
) agg
where c.id = agg.keep_id;

delete from item_claims c
using (
  select unnest((array_agg(id order by created_at, id))[2:]) as drop_id
  from item_claims
  group by item_id, trip_member_id, kind
  having count(*) > 1
) agg
where c.id = agg.drop_id;

alter table item_claims
  add constraint item_claims_item_member_kind_key
  unique (item_id, trip_member_id, kind);

-- claim_item (latest form: 0007): a repeat claim now merges instead of
-- duplicating. greatest() rather than sum — clicking twice is the same
-- promise said twice, not two promises.
create or replace function public.claim_item(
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
  on conflict (item_id, trip_member_id, kind)
  do update set quantity_claimed = greatest(item_claims.quantity_claimed, excluded.quantity_claimed)
  returning * into v_claim;

  update items set status = 'claimed' where id = p_item_id and status = 'unclaimed';

  return v_claim;
end;
$$;

-- set_item_status (latest form: 0006): the pack-implies-claim side effect had
-- a count-then-insert race — two concurrent packs could both insert. The
-- constraint now backstops it; on conflict, the existing claim stands.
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
        values (p_item_id, v_member_id, 1, 'assigned')
        on conflict (item_id, trip_member_id, kind) do nothing;
      end if;
    end if;
  end if;

  update items set status = p_status::item_status where id = p_item_id returning * into v_item;
  return v_item;
end;
$$;

-- accept_offer (latest form: 0008): flipping an offer's kind to 'assigned'
-- can now collide with a commitment the same person already holds. In that
-- case the accepted spare joins their commitment — quantities add, because a
-- spare on top of "I'll bring 2" is a third physical thing — and the offer
-- row goes away.
create or replace function public.accept_offer(p_claim_id uuid)
returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer item_claims;
  v_claim item_claims;
  v_list_id uuid;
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
  else
    update item_claims
    set kind = 'assigned'
    where id = v_offer.id
    returning * into v_claim;
  end if;

  update items set status = 'claimed'
  where id = v_claim.item_id and status = 'unclaimed';

  return v_claim;
end;
$$;
