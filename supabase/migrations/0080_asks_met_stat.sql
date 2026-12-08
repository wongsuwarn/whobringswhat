-- ---------------------------------------------------------------------------
-- "Asks met" (account-stats redesign, KPI tile row): a new lifetime stat
-- counting asks this person fulfilled, distinct from "spares offered".
--
-- trip_asks.resolved_by (0036) already records whoever moved an ask to
-- 'sorted' via sort_ask — no new tracking needed, just a new aggregate
-- alongside the existing ones in my_lifetime_stats(). Captain decision
-- (2026-07-31): kept separate from spares_offered on purpose — fulfilling a
-- want someone posted is a different generous act from having a literal
-- spare on hand (item_claims.kind = 'offer').
--
-- Adding a column to an existing `returns table (...)` requires `drop
-- function` first, or `create or replace` mints an ambiguous overload
-- instead of replacing it — the exact hazard AGENTS.md's Migrations section
-- already warns about (confirmed the hard way once, migration 0079).
-- ---------------------------------------------------------------------------

drop function public.my_lifetime_stats();

create function public.my_lifetime_stats()
returns table (
  trips_count int,
  events_count int,
  items_brought int,
  spares_offered int,
  lent_count int,
  asks_met int
)
language sql
security definer
set search_path = public
stable
as $$
  with mine as (
    select tm.id as member_id, t.id as trip_id, t.kind as trip_kind, t.end_date
    from trip_members tm
    join trips t on t.id = tm.trip_id
    where tm.user_id = auth.uid() and not t.is_demo
  ),
  my_claims as (
    select c.id, c.kind, c.item_id, c.trip_member_id,
           m.trip_id, m.end_date
    from item_claims c
    join mine m on m.member_id = c.trip_member_id
  )
  select
    (select count(distinct trip_id) from mine where trip_kind = 'trip')::int,
    (select count(distinct trip_id) from mine where trip_kind = 'event')::int,
    (select count(*) from my_claims where kind = 'assigned')::int,
    (select count(*) from my_claims where kind = 'offer')::int,
    (select count(*)
     from my_claims c
     join items i on i.id = c.item_id
     join lists l on l.id = i.list_id
     where c.kind = 'assigned'
       and i.is_gear
       and i.status <> 'not_needed'
       and l.subgroup_id is null
       and l.owner_member_id is null
       and c.end_date < current_date
       and exists (
         select 1 from trip_members tm2
         where tm2.trip_id = c.trip_id
           and tm2.id <> c.trip_member_id
           and not tm2.is_dependent
       ))::int,
    (select count(*)
     from trip_asks a
     join mine m on m.member_id = a.resolved_by
     where a.status = 'sorted')::int;
$$;

grant execute on function public.my_lifetime_stats() to authenticated;
