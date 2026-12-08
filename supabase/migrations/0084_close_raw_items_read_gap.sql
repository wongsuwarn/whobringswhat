-- Closes the raw-API packed-status leak: `authenticated`/`anon` still held a
-- plain table-level SELECT grant on `items`, so a direct
-- `GET /rest/v1/items?select=status` (or `.from("items")` in supabase-js)
-- bypassed the column-level masking `items_visible` (0081) provides and
-- returned the true `packed` status to a non-claimant trip member. Full
-- investigation, live verification, and the exact SQL below are recorded in
-- the scout report at
-- data/wpt-pack-status-raw-api-gap/report.md (firstmate repo).
--
-- Part A: items_visible must stop being security_invoker — with it, the view
-- re-runs 0070's row filter as the querying role, which needs the same table
-- grant on `items` that Part C is about to revoke, breaking the view itself
-- for everyone (confirmed live in the scout report's rolled-back transaction
-- test). This is 0082's fix, unchanged.
drop view public.items_visible;

create view public.items_visible
as
select
  i.id, i.list_id, i.name, i.category, i.quantity_needed, i.notes,
  case
    when i.status = 'packed' and not is_item_claimant(i.id)
      then 'claimed'::item_status
    else i.status
  end as status,
  i.meal_id, i.created_by, i.created_at, i.charge_state, i.pack_last,
  i.sort_order, i.for_member_id, i.is_gear, i.updated_at
from items i
where exists (
  select 1 from lists l
  where l.id = i.list_id
    and is_trip_member(l.trip_id)
    and list_owner_visible(l.owner_member_id)
);

grant select on public.items_visible to authenticated;
revoke select on public.items_visible from anon;

-- Part B: item_claims' and trip_messages' own SELECT policies reference
-- `items` directly inside their USING clause, which evaluates with the
-- *querying role's* privileges — so revoking `items`' table grant (Part C)
-- would break those two reads too, not just direct-`items` reads. Two
-- separate security definer predicates (not one shared one) let each policy
-- keep its own exact existing check, transcribed verbatim, rather than
-- resting on an invariant (that trip_messages.item_id always matches
-- trip_messages.trip_id) that at least one writer — 0067_demo_messages.sql,
-- which inserts trip_messages rows directly inside its own security definer
-- seeder — doesn't go through post_message to guarantee.
create function public.item_claim_visible(p_item_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from items i
    join lists l on l.id = i.list_id
    where i.id = p_item_id
      and is_trip_member(l.trip_id)
      and list_owner_visible(l.owner_member_id)
  );
$$;

grant execute on function public.item_claim_visible(uuid) to authenticated, anon;

create function public.message_item_visible(p_item_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select p_item_id is null
    or exists (
      select 1
      from items i
      join lists l on l.id = i.list_id
      where i.id = p_item_id
        and list_owner_visible(l.owner_member_id)
    );
$$;

grant execute on function public.message_item_visible(uuid) to authenticated, anon;

drop policy "trip members can view claims" on item_claims;
create policy "trip members can view claims" on item_claims
  for select using (item_claim_visible(item_claims.item_id));

drop policy "trip members can view messages" on trip_messages;
create policy "trip members can view messages" on trip_messages
  for select using (
    is_trip_member(trip_id) and message_item_visible(item_id)
  );

-- Part C: the actual lockdown. Safe now that Part A makes items_visible run
-- as its owner (not the querying role) and Part B moved item_claims'/
-- trip_messages' own policies off a direct `items` grant dependency.
revoke select on public.items from authenticated, anon;
