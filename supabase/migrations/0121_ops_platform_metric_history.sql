-- Mission Control: persist the live-only connection and platform gauges in
-- the existing daily history so their baselines can be trended over time.
-- Historical rows deliberately stay null; inventing old point-in-time values
-- would be less honest than starting each series on the day this ships.
--
-- Prometheus is only reachable from the Next.js layer, so the snapshot RPC
-- now accepts those values from the service-role-only cron route. Connections
-- are passed the same way to keep one timestamped sample across every gauge.

alter table public.metrics_snapshots
  add column connections integer,
  add column platform_disk_used_bytes bigint,
  add column platform_disk_total_bytes bigint,
  add column platform_memory_used_bytes bigint,
  add column platform_memory_total_bytes bigint,
  add column platform_load1 double precision;

alter table public.metrics_snapshots
  add constraint metrics_snapshots_connections_nonnegative
    check (connections is null or connections >= 0),
  add constraint metrics_snapshots_disk_used_nonnegative
    check (platform_disk_used_bytes is null or platform_disk_used_bytes >= 0),
  add constraint metrics_snapshots_disk_total_positive
    check (platform_disk_total_bytes is null or platform_disk_total_bytes > 0),
  add constraint metrics_snapshots_memory_used_nonnegative
    check (platform_memory_used_bytes is null or platform_memory_used_bytes >= 0),
  add constraint metrics_snapshots_memory_total_positive
    check (platform_memory_total_bytes is null or platform_memory_total_bytes > 0),
  add constraint metrics_snapshots_load1_nonnegative
    check (platform_load1 is null or platform_load1 >= 0);

-- The parameter list changes, so this must be a drop before recreate rather
-- than create-or-replace (which would leave an ambiguous overload).
drop function public.record_ops_snapshot(text, text[]);

create function public.record_ops_snapshot(
  p_founder_email text,
  p_excluded_emails text[],
  p_connections integer default null,
  p_platform_disk_used_bytes bigint default null,
  p_platform_disk_total_bytes bigint default null,
  p_platform_memory_used_bytes bigint default null,
  p_platform_memory_total_bytes bigint default null,
  p_platform_load1 double precision default null
)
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
    item_count, claim_count, message_count,
    connections,
    platform_disk_used_bytes, platform_disk_total_bytes,
    platform_memory_used_bytes, platform_memory_total_bytes,
    platform_load1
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
    (select count(*)::int from trip_messages),
    p_connections,
    p_platform_disk_used_bytes,
    p_platform_disk_total_bytes,
    p_platform_memory_used_bytes,
    p_platform_memory_total_bytes,
    p_platform_load1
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
    message_count = excluded.message_count,
    connections = excluded.connections,
    platform_disk_used_bytes = excluded.platform_disk_used_bytes,
    platform_disk_total_bytes = excluded.platform_disk_total_bytes,
    platform_memory_used_bytes = excluded.platform_memory_used_bytes,
    platform_memory_total_bytes = excluded.platform_memory_total_bytes,
    platform_load1 = excluded.platform_load1
$$;

-- This remains a service-role-only write surface. Explicit role revokes are
-- required in addition to PUBLIC because this project's default privileges
-- grant new functions directly to anon/authenticated.
revoke all on function public.record_ops_snapshot(
  text, text[], integer, bigint, bigint, bigint, bigint, double precision
) from public, anon, authenticated;
grant execute on function public.record_ops_snapshot(
  text, text[], integer, bigint, bigint, bigint, bigint, double precision
) to service_role;
