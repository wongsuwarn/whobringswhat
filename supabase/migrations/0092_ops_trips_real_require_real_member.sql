-- ops_metrics()/record_ops_snapshot()'s trips_real (and weekly_trips) counted
-- any created_by is null trip as "real" unconditionally, on the assumption
-- that a null created_by only happens when a real owner deleted their
-- account. In practice it also happens when a scratch/test trip is inserted
-- directly against the database (bypassing create_trip) and never linked to
-- any account at all — confirmed live: 3 such trips
-- ("WPT Asks-Met Test Trip", "Gear toggle test trip", "Borrowed Gear Test
-- Trip") inflated trips_real to 3 while users_total read 0. See
-- data/wpt-ops-zero-accounts-three-trips/report.md (firstmate repo) for the
-- full investigation.
--
-- Fix: a null-owner trip only counts as real if it has some other
-- currently-linked member who is a real, non-test account — "did a real
-- person ever touch this," closer to what the dashboard means by "real"
-- than created_by alone. Named, accepted tradeoff: a genuinely real trip
-- whose creator deleted their account *and* every other member is still
-- unlinked (invited but nobody claimed a name yet) will now read as
-- excluded too. AGENTS.md notes delete_own_account normally blocks deletion
-- once anyone else has joined, so this case should be rare-to-impossible via
-- the in-app write path; the exposure is really about out-of-band writes
-- bypassing that guarantee — same root cause as the 3 trips this fixes.
-- Defense in depth, not a complete fix on its own (see also the AGENTS.md
-- process note added alongside this migration).

drop function public.ops_metrics(text, text[]);
drop function public.record_ops_snapshot(text, text[]);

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
  -- A trip with no creator at all (null created_by) only counts as real if
  -- some other current member is a real, non-test linked account — see
  -- migration header.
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
    (select count(*)::int from trips t where not t.is_demo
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
     )),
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
