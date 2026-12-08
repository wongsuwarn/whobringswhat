-- Mission Control growth numbers currently count the founder's own dev/test
-- activity alongside real users, because the schema has no concept of
-- "founder" or "test" account (only trips.is_demo, which marks just the two
-- built-in canonical demo trip/event, not real rows created ad hoc while
-- developing). This filters the accounts/trips/joins side of ops_metrics()
-- and record_ops_snapshot() using two app-supplied inputs — the founder's
-- own email (plus any local+tag@domain variant, the documented
-- founder+…@ test-account convention, see AGENTS.md) and a
-- manually-curated list (src/lib/ops/test-accounts.ts) for test accounts
-- that predate or don't follow that convention.
--
-- Deliberately NOT filtered: last_activity_at (its only job is "did the API
-- see traffic recently" for the free-tier auto-pause clock — the founder's
-- own dev activity is real traffic that genuinely delays auto-pause), and
-- the lists/items/claims/messages/asks/gear footer counts (out of scope —
-- the captain's ask was specifically accounts/trips/joins).

-- Single shared check so the exclusion logic can't drift between the two
-- functions that need it, same reasoning isFounder()'s own comment gives
-- for being one shared check (src/lib/ops/founder.ts).
create or replace function public.test_account_ids(p_founder_email text, p_excluded_emails text[])
returns table(id uuid)
language sql
security definer
set search_path = public
stable
as $$
  select u.id
  from auth.users u
  where (p_founder_email is not null and lower(u.email) = lower(p_founder_email))
     or (p_founder_email is not null and lower(u.email) like
         lower(split_part(p_founder_email, '@', 1)) || '+%@' || lower(split_part(p_founder_email, '@', 2)))
     or lower(u.email) = any(select lower(e) from unnest(coalesce(p_excluded_emails, '{}')) e)
$$;
revoke all on function public.test_account_ids(text, text[]) from public, anon, authenticated;
grant execute on function public.test_account_ids(text, text[]) to service_role;

-- create or replace does not change an existing function's parameter list —
-- a defaulted trailing parameter would create a second, ambiguous overload
-- (the exact hazard AGENTS.md's Migrations section warns about). Both
-- functions gain parameters here, so drop first.
drop function public.ops_metrics();
drop function public.record_ops_snapshot();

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
  'trips_real', (select count(*) from trips where not is_demo
                 and (created_by is null or created_by not in (select id from test_ids))),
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
      from auth.users where id not in (select id from test_ids) group by 1
    ) c on c.wk = w.wk
  ),
  'weekly_trips', (
    select jsonb_agg(coalesce(c.n, 0) order by w.wk)
    from weeks w
    left join (
      select date_trunc('week', created_at) as wk, count(*) as n
      from trips where not is_demo
        and (created_by is null or created_by not in (select id from test_ids))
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

create or replace function public.record_ops_snapshot(p_founder_email text, p_excluded_emails text[])
returns void
language sql
security definer
set search_path = public
as $$
  with test_ids as (
    select id from test_account_ids(p_founder_email, p_excluded_emails)
  )
  insert into metrics_snapshots (
    captured_on, db_bytes, user_count, active_30d_count,
    trip_count, demo_trip_count, invite_join_count,
    item_count, claim_count, message_count
  )
  select
    current_date,
    pg_database_size(current_database()),
    (select count(*)::int from auth.users where id not in (select id from test_ids)),
    (select count(*)::int from auth.users
     where last_sign_in_at >= now() - interval '30 days'
       and id not in (select id from test_ids)),
    (select count(*)::int from trips where not is_demo
     and (created_by is null or created_by not in (select id from test_ids))),
    (select count(*)::int from trips where is_demo),
    (select count(*)::int
     from trip_members m
     join trips t on t.id = m.trip_id
     where m.user_id is not null
       and m.user_id is distinct from t.created_by
       and not t.is_demo
       and m.user_id not in (select id from test_ids)
       and (t.created_by is null or t.created_by not in (select id from test_ids))),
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
revoke all on function public.ops_metrics(text, text[]) from public, anon, authenticated;
revoke all on function public.record_ops_snapshot(text, text[]) from public, anon, authenticated;
grant execute on function public.ops_metrics(text, text[]) to service_role;
grant execute on function public.record_ops_snapshot(text, text[]) to service_role;

-- Historical backfill: existing metrics_snapshots rows (thin history — this
-- feature is recent) were recorded with the old, unfiltered counts. Every
-- underlying row still exists with its original created_at, so recompute
-- each captured_on day's counts as of end-of-that-day under the new
-- exclusion, so the growth trend doesn't show a false cliff on ship day.
-- This uses the literal test-account list as it stands today (hardcoded
-- below, mirroring src/lib/ops/test-accounts.ts + the founder's own
-- address) since a migration can't read an app-layer env var/constant.
do $$
declare
  -- The real addresses were replaced with placeholders before the repo was
  -- published. This one-off backfill already ran on the live database with
  -- the real list; on a fresh build it has no snapshots to recompute.
  v_founder_email text := 'founder@example.com';
  v_excluded_emails text[] := array[
    'test-account-1@example.com',
    'test-account-2@example.com',
    'test-account-3@example.com'
  ];
  r record;
  v_excluded_ids uuid[];
begin
  select array_agg(id) into v_excluded_ids from test_account_ids(v_founder_email, v_excluded_emails);

  for r in select captured_on from metrics_snapshots order by captured_on loop
    update metrics_snapshots s
    set
      user_count = (
        select count(*)::int from auth.users
        where created_at < r.captured_on + 1
          and not (id = any(v_excluded_ids))
      ),
      active_30d_count = (
        select count(*)::int from auth.users
        where created_at < r.captured_on + 1
          and last_sign_in_at >= (r.captured_on + 1)::timestamptz - interval '30 days'
          and not (id = any(v_excluded_ids))
      ),
      trip_count = (
        select count(*)::int from trips
        where created_at < r.captured_on + 1
          and not is_demo
          and (created_by is null or not (created_by = any(v_excluded_ids)))
      ),
      invite_join_count = (
        select count(*)::int
        from trip_members m
        join trips t on t.id = m.trip_id
        where m.joined_at < r.captured_on + 1
          and m.user_id is not null
          and m.user_id is distinct from t.created_by
          and not t.is_demo
          and not (m.user_id = any(v_excluded_ids))
          and (t.created_by is null or not (t.created_by = any(v_excluded_ids)))
      )
    where s.captured_on = r.captured_on;
  end loop;
end $$;
