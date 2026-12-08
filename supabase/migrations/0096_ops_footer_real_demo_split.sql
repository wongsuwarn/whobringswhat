-- Extend the real-vs-demo split already shipped for trips (trips_real/
-- trips_demo, 0092) to the Mission Control (/ops) footer counts. Captain
-- decision (data/wpt-ops-dashboard-upgrade-design/captain-decisions.md,
-- footer-counts-real-vs-demo-split): 0085's own header comment marked
-- lists/items/claims/messages/asks/gear as "out of scope — the captain's
-- ask was specifically accounts/trips/joins," but a live pull showed 45
-- demo trips against 1 real one, so the footer's single undifferentiated
-- "269 lists · 1175 items · ..." line is overwhelmingly sample content
-- with no way to tell. This re-expands that scope for exactly the five
-- tables that join cleanly to a trip:
--   lists.trip_id -> trips.id
--   items.list_id -> lists.id -> trips.id
--   item_claims.item_id -> items.id -> lists.id -> trips.id
--   trip_messages.trip_id -> trips.id directly
--   trip_asks.trip_id -> trips.id directly
--
-- person_gear is deliberately left unfiltered and unsplit: it has no
-- trip_id at all, only a person_key and a mutable last_trip_id that gets
-- overwritten trip to trip (0043's own header) — gear memory is
-- intentionally cross-trip per person, so "real vs demo" doesn't map onto
-- it the way it does onto trip-scoped data.
--
-- real_trip_ids/demo_trip_ids mirror trips_real/trips_demo's own inline
-- predicates exactly (including 0092's null-owner "some other real linked
-- member" carve-out) so a list/item/claim/message/ask is bucketed the
-- same way its trip already is. A trip owned by a test account but not
-- marked demo falls into neither bucket, same as trips_real/trips_demo
-- themselves already accept — this is existing, deliberate behavior, not
-- a new gap introduced here.
--
-- Same parameter list as the existing function, so create or replace is
-- safe here — no drop needed (AGENTS.md's Migrations warning is about a
-- changed parameter list, not a changed return shape).

create or replace function public.ops_metrics(p_founder_email text, p_excluded_emails text[])
returns jsonb
language sql
security definer
set search_path = public
as $$
with weeks as (
  -- This week and the seven before it, oldest first — enough for a
  -- sparkline, cheap enough to compute live on every page view.
  select generate_series(
    date_trunc('week', now()) - interval '7 weeks',
    date_trunc('week', now()),
    interval '1 week'
  ) as wk
),
test_ids as (
  select id from test_account_ids(p_founder_email, p_excluded_emails)
),
real_trip_ids as (
  select t.id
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
demo_trip_ids as (
  select t.id from trips t where t.is_demo
)
select jsonb_build_object(
  'db_bytes', pg_database_size(current_database()),
  'connections', (select count(*) from pg_stat_activity where datname = current_database()),
  'max_connections', current_setting('max_connections')::int,

  'users_total', (select count(*) from auth.users where id not in (select id from test_ids)),
  -- A floor estimate, not MAU: last_sign_in_at only moves on sign-in events,
  -- so someone who stays signed in for months reads as inactive.
  'active_30d', (select count(*) from auth.users
                 where last_sign_in_at >= now() - interval '30 days'
                   and id not in (select id from test_ids)),
  'excluded_test_accounts', (select count(*) from test_ids),

  -- Proxy for "when did the API last see traffic" (the auto-pause clock).
  -- The cron itself is the real keep-alive; this is the human-activity view.
  -- Deliberately unfiltered: the founder's own dev traffic genuinely delays
  -- auto-pause, and hiding it here would misreport actual pause risk.
  'last_activity_at', greatest(
    (select max(created_at) from trips),
    (select max(created_at) from items),
    (select max(created_at) from item_claims),
    (select max(created_at) from trip_messages),
    (select max(last_sign_in_at) from auth.users)
  ),

  -- A trip whose creator is a test account is treated as test data even if
  -- a real person later joined it — the simplest, most defensible default.
  -- A trip with no creator at all (null created_by) only counts as real if
  -- some other current member is a real, non-test linked account — see
  -- 0092's header.
  'trips_real', (
    select count(*) from trips t where not t.is_demo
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
  'trips_demo', (select count(*) from trips where is_demo),

  -- People who arrived through a join link: linked members who aren't the
  -- trip's creator, on real trips. is distinct from, because created_by is
  -- nullable (owner may have deleted their account).
  'invite_joins', (
    select count(*)
    from trip_members m
    join trips t on t.id = m.trip_id
    where m.user_id is not null
      and m.user_id is distinct from t.created_by
      and not t.is_demo
      and m.user_id not in (select id from test_ids)
      and (t.created_by is null or t.created_by not in (select id from test_ids))
  ),

  -- Real-vs-demo split for the footer line, bucketed by each row's own
  -- trip via real_trip_ids/demo_trip_ids above.
  'lists_real', (select count(*) from lists l where l.trip_id in (select id from real_trip_ids)),
  'lists_demo', (select count(*) from lists l where l.trip_id in (select id from demo_trip_ids)),
  'items_real', (
    select count(*) from items i
    join lists l on l.id = i.list_id
    where l.trip_id in (select id from real_trip_ids)
  ),
  'items_demo', (
    select count(*) from items i
    join lists l on l.id = i.list_id
    where l.trip_id in (select id from demo_trip_ids)
  ),
  'claims_real', (
    select count(*) from item_claims ic
    join items i on i.id = ic.item_id
    join lists l on l.id = i.list_id
    where l.trip_id in (select id from real_trip_ids)
  ),
  'claims_demo', (
    select count(*) from item_claims ic
    join items i on i.id = ic.item_id
    join lists l on l.id = i.list_id
    where l.trip_id in (select id from demo_trip_ids)
  ),
  'messages_real', (select count(*) from trip_messages tm where tm.trip_id in (select id from real_trip_ids)),
  'messages_demo', (select count(*) from trip_messages tm where tm.trip_id in (select id from demo_trip_ids)),
  'asks_real', (select count(*) from trip_asks ta where ta.trip_id in (select id from real_trip_ids)),
  'asks_demo', (select count(*) from trip_asks ta where ta.trip_id in (select id from demo_trip_ids)),
  -- person_gear has no trip_id (only person_key + a mutable last_trip_id,
  -- see 0043) — left as a single unfiltered number, see header above.
  'gear', (select count(*) from person_gear),

  'weekly_signups', (
    select jsonb_agg(coalesce(c.n, 0) order by w.wk)
    from weeks w
    left join (
      select date_trunc('week', created_at) as wk, count(*) as n
      from auth.users where id not in (select id from test_ids) group by 1
    ) c on c.wk = w.wk
  ),
  'weekly_trips', (
    select jsonb_agg(coalesce(c.n, 0) order by w.wk)
    from weeks w
    left join (
      select date_trunc('week', t.created_at) as wk, count(*) as n
      from trips t where not t.is_demo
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
      group by 1
    ) c on c.wk = w.wk
  ),
  -- Bucketed by joined_at, which for a member the owner named ahead of time
  -- is when the row was created, not when the person claimed it ("that's me"
  -- links user_id without touching joined_at). Close enough for a trend.
  'weekly_joins', (
    select jsonb_agg(coalesce(c.n, 0) order by w.wk)
    from weeks w
    left join (
      select date_trunc('week', m.joined_at) as wk, count(*) as n
      from trip_members m
      join trips t on t.id = m.trip_id
      where m.user_id is not null
        and m.user_id is distinct from t.created_by
        and not t.is_demo
        and m.user_id not in (select id from test_ids)
        and (t.created_by is null or t.created_by not in (select id from test_ids))
      group by 1
    ) c on c.wk = w.wk
  )
)
$$;

revoke all on function public.ops_metrics(text, text[]) from public, anon, authenticated;
grant execute on function public.ops_metrics(text, text[]) to service_role;
