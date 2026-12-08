-- Mission Control (/ops): founder-only aggregates, service-role-only surface.
--
-- The app runs on free tiers that don't bill overage — they block or pause
-- instead (Supabase: writes blocked at 500 MB, project auto-paused after ~a
-- week without API activity). These two functions are the readable half of
-- the early-warning system; the /ops page renders them. Neither is callable
-- by anon or authenticated — this is not an in-app admin surface, it's a
-- read-only gauge cluster reached only through the service-role key on the
-- server, for a page that 404s for anyone but the founder.
--
-- record_ops_snapshot() is called by a once-daily Vercel cron. That daily
-- call is also, deliberately, the keep-alive that stops the free-tier
-- auto-pause — don't "optimise" the cron away.

-- One row per day. db_bytes is the column that earns the table its keep:
-- everything countable is reconstructible from created_at forever, but
-- database size has no history unless we write one down.
create table metrics_snapshots (
  captured_on date primary key,
  captured_at timestamptz not null default now(),
  db_bytes bigint not null,
  user_count int not null,
  active_30d_count int not null,
  trip_count int not null,          -- real trips only
  demo_trip_count int not null,
  invite_join_count int not null,
  item_count int not null,
  claim_count int not null,
  message_count int not null
);

-- RLS on with no policies: invisible to anon/authenticated even if a table
-- grant ever slips through. The service role bypasses RLS by design.
alter table metrics_snapshots enable row level security;
revoke all on metrics_snapshots from anon, authenticated;

create or replace function public.ops_metrics()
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
)
select jsonb_build_object(
  'db_bytes', pg_database_size(current_database()),
  'connections', (select count(*) from pg_stat_activity where datname = current_database()),
  'max_connections', current_setting('max_connections')::int,

  'users_total', (select count(*) from auth.users),
  -- A floor estimate, not MAU: last_sign_in_at only moves on sign-in events,
  -- so someone who stays signed in for months reads as inactive.
  'active_30d', (select count(*) from auth.users
                 where last_sign_in_at >= now() - interval '30 days'),

  -- Proxy for "when did the API last see traffic" (the auto-pause clock).
  -- The cron itself is the real keep-alive; this is the human-activity view.
  'last_activity_at', greatest(
    (select max(created_at) from trips),
    (select max(created_at) from items),
    (select max(created_at) from item_claims),
    (select max(created_at) from trip_messages),
    (select max(last_sign_in_at) from auth.users)
  ),

  'trips_real', (select count(*) from trips where not is_demo),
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
  ),

  'lists', (select count(*) from lists),
  'items', (select count(*) from items),
  'claims', (select count(*) from item_claims),
  'messages', (select count(*) from trip_messages),
  'asks', (select count(*) from trip_asks),
  'gear', (select count(*) from person_gear),

  'weekly_signups', (
    select jsonb_agg(coalesce(c.n, 0) order by w.wk)
    from weeks w
    left join (
      select date_trunc('week', created_at) as wk, count(*) as n
      from auth.users group by 1
    ) c on c.wk = w.wk
  ),
  'weekly_trips', (
    select jsonb_agg(coalesce(c.n, 0) order by w.wk)
    from weeks w
    left join (
      select date_trunc('week', created_at) as wk, count(*) as n
      from trips where not is_demo group by 1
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
      group by 1
    ) c on c.wk = w.wk
  )
)
$$;

create or replace function public.record_ops_snapshot()
returns void
language sql
security definer
set search_path = public
as $$
  insert into metrics_snapshots (
    captured_on, db_bytes, user_count, active_30d_count,
    trip_count, demo_trip_count, invite_join_count,
    item_count, claim_count, message_count
  )
  select
    current_date,
    pg_database_size(current_database()),
    (select count(*)::int from auth.users),
    (select count(*)::int from auth.users
     where last_sign_in_at >= now() - interval '30 days'),
    (select count(*)::int from trips where not is_demo),
    (select count(*)::int from trips where is_demo),
    (select count(*)::int
     from trip_members m
     join trips t on t.id = m.trip_id
     where m.user_id is not null
       and m.user_id is distinct from t.created_by
       and not t.is_demo),
    (select count(*)::int from items),
    (select count(*)::int from item_claims),
    (select count(*)::int from trip_messages)
  on conflict (captured_on) do update set
    captured_at = now(),
    db_bytes = excluded.db_bytes,
    user_count = excluded.user_count,
    active_30d_count = excluded.active_30d_count,
    trip_count = excluded.trip_count,
    demo_trip_count = excluded.demo_trip_count,
    invite_join_count = excluded.invite_join_count,
    item_count = excluded.item_count,
    claim_count = excluded.claim_count,
    message_count = excluded.message_count
$$;

-- Functions default to execute-for-PUBLIC; the revoke from public is the
-- load-bearing line. Nothing here is reachable from a user's JWT.
revoke all on function public.ops_metrics() from public, anon, authenticated;
revoke all on function public.record_ops_snapshot() from public, anon, authenticated;
grant execute on function public.ops_metrics() to service_role;
grant execute on function public.record_ops_snapshot() to service_role;
