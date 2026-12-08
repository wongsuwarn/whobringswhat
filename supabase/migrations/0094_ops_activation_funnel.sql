-- Founder activation funnel for Mission Control (/ops): gathering created ->
-- another person joins -> first gap closed. Captain decision (see
-- data/wpt-ops-dashboard-upgrade-design/captain-decisions.md,
-- activation-funnel-shape-and-tracking): ship a 3-step funnel, deliberately
-- omitting the "invite shared" middle stage rather than adding new
-- tracking to observe it — no RPC/table in this schema logs a copy-link
-- click or an invite-preview view, and none should be added to make this
-- funnel complete.
--
-- Each stage reuses an existing, already-shipped predicate rather than
-- inventing a new "real" definition:
--   - "real trip" is exactly ops_metrics()'s trips_real definition (0092),
--     including the null-owner "some other real linked member" carve-out.
--   - "another person joins" is exactly ops_metrics()'s invite_joins
--     predicate: a linked member distinct from the trip's creator.
--   - "first gap closed" sums item_claims per item, restricted to
--     kind = 'assigned' (never 'offer'), matching itemProgress()'s
--     commitment definition in src/lib/items.ts — an offer never counts
--     toward closing a gap there, and it must not count here either. No
--     ordering/timestamp is carried through (elapsed time between stages
--     is a nice-to-have this version skips), so a plain per-item sum
--     answers "did any item's commitments ever reach what's needed" —
--     equivalent to the report's running-sum sketch once only the
--     boolean "reached or not" is kept, not the moment it happened.

create or replace function public.ops_activation_funnel(p_founder_email text, p_excluded_emails text[])
returns jsonb
language sql
security definer
set search_path = public
as $$
with test_ids as (
  select id from test_account_ids(p_founder_email, p_excluded_emails)
),
real_trips as (
  select t.id, t.created_by
  from trips t
  where not t.is_demo
    and (
      (t.created_by is not null and t.created_by not in (select id from test_ids))
      or (
        t.created_by is null
        and exists (
          select 1 from trip_members m
          where m.trip_id = t.id
            and m.user_id is not null
            and m.user_id not in (select id from test_ids)
        )
      )
    )
),
joined_trips as (
  select distinct m.trip_id
  from trip_members m
  join real_trips rt on rt.id = m.trip_id
  where m.user_id is not null
    and m.user_id is distinct from rt.created_by
    and m.user_id not in (select id from test_ids)
),
-- Funnel stages nest: gap-closed is a subset of joined, which is a subset
-- of created, so conversion rates between stages never exceed 100%. A
-- committed item on a solo real trip (nobody else ever joined) must not
-- count here, or "first gap closed" would stop being downstream of
-- "another person joins."
committed_per_item as (
  select l.trip_id, i.quantity_needed, sum(ic.quantity_claimed) as committed
  from item_claims ic
  join items i on i.id = ic.item_id
  join lists l on l.id = i.list_id
  join joined_trips jt on jt.trip_id = l.trip_id
  where ic.kind = 'assigned'
  group by l.trip_id, i.id, i.quantity_needed
),
gap_closed_trips as (
  select distinct trip_id
  from committed_per_item
  where committed >= quantity_needed
)
select jsonb_build_object(
  'created', (select count(*) from real_trips),
  'joined', (select count(*) from joined_trips),
  'gap_closed', (select count(*) from gap_closed_trips)
)
$$;

-- Functions default to execute-for-PUBLIC; the revoke from public is the
-- load-bearing line, matching ops_metrics()/record_ops_snapshot() (0092).
revoke all on function public.ops_activation_funnel(text, text[]) from public, anon, authenticated;
grant execute on function public.ops_activation_funnel(text, text[]) to service_role;
