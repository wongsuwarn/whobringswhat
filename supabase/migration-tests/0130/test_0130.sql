-- test_0130.sql: grant matrix after every migration, for a THROWAWAY Postgres only.
-- APPLY ORDER: supabase_shim.sql, then 0001..0128 (0127/apply_all.sh then
-- 0128/run_after_0127.sh), then remaining migrations (this folder's runner),
-- then this file. NEVER point this at a live Supabase project.

\set ON_ERROR_STOP on
\set VERBOSITY terse
\pset pager off
set client_min_messages = notice;

\i expected_grants.sql

create schema if not exists t0130;
drop table if exists t0130.results;
create table t0130.results (n serial primary key, id text not null, what text not null);

create or replace function t0130.expect(p_ok boolean, p_id text, p_what text, p_actual text default null)
returns void
language plpgsql security definer
as $$
begin
  if p_ok is true then
    insert into t0130.results (id, what) values (p_id, p_what);
    raise notice 'PASS  %  %', p_id, p_what;
  else
    raise exception 'FAIL  %  %  (actual: %)', p_id, p_what, coalesce(p_actual, 'null or false');
  end if;
end
$$;

-- Every expected signature exists (regprocedure cast fails otherwise) and
-- has_function_privilege matches the table for anon / authenticated. PUBLIC
-- is asserted only where 0130 (or an earlier lock-away) revoked it.
do $$
declare
  r record;
  got_public boolean;
  got_anon boolean;
  got_auth boolean;
  oid_ok boolean;
begin
  for r in select * from expected_privilege order by name loop
    begin
      perform r.sig::regprocedure;
      oid_ok := true;
    exception when undefined_function then
      oid_ok := false;
    end;
    perform t0130.expect(oid_ok, 'E.' || r.name, 'function ' || r.sig || ' exists',
      case when oid_ok then null else 'missing' end);

    got_public := has_function_privilege('public', r.sig::regprocedure, 'execute');
    got_anon := has_function_privilege('anon', r.sig::regprocedure, 'execute');
    got_auth := has_function_privilege('authenticated', r.sig::regprocedure, 'execute');

    perform t0130.expect(got_anon is not distinct from r.anon,
      'A.' || r.name, r.name || ' anon execute is ' || r.anon::text,
      got_anon::text);
    perform t0130.expect(got_auth is not distinct from r.authenticated,
      'U.' || r.name, r.name || ' authenticated execute is ' || r.authenticated::text,
      got_auth::text);
    if r.assert_public_revoked then
      perform t0130.expect(got_public is false,
        'P.' || r.name, r.name || ' is not executable by PUBLIC',
        got_public::text);
    end if;
  end loop;
end
$$;

-- The two helpers must not be executable by the API roles or PUBLIC.
select t0130.expect(
  not has_function_privilege('anon', 'public.mint_or_reuse_person_key(uuid)'::regprocedure, 'execute')
  and not has_function_privilege('authenticated', 'public.mint_or_reuse_person_key(uuid)'::regprocedure, 'execute')
  and not has_function_privilege('public', 'public.mint_or_reuse_person_key(uuid)'::regprocedure, 'execute'),
  'H.mint_or_reuse_person_key',
  'mint_or_reuse_person_key is not executable by anon, authenticated or PUBLIC');
select t0130.expect(
  not has_function_privilege('anon', 'public.list_broadcast_topic(uuid)'::regprocedure, 'execute')
  and not has_function_privilege('authenticated', 'public.list_broadcast_topic(uuid)'::regprocedure, 'execute')
  and not has_function_privilege('public', 'public.list_broadcast_topic(uuid)'::regprocedure, 'execute'),
  'H.list_broadcast_topic',
  'list_broadcast_topic is not executable by anon, authenticated or PUBLIC');

-- search_path pinned on the three Advisor-flagged functions.
select t0130.expect(
  coalesce((select proconfig from pg_proc where oid = 'public.is_person_color(text)'::regprocedure), '{}')
    @> array['search_path=public'],
  'S.is_person_color', 'is_person_color has search_path=public',
  (select array_to_string(proconfig, ',') from pg_proc where oid = 'public.is_person_color(text)'::regprocedure));
select t0130.expect(
  coalesce((select proconfig from pg_proc where oid = 'public.set_updated_at()'::regprocedure), '{}')
    @> array['search_path=public'],
  'S.set_updated_at', 'set_updated_at has search_path=public',
  (select array_to_string(proconfig, ',') from pg_proc where oid = 'public.set_updated_at()'::regprocedure));
select t0130.expect(
  coalesce((select proconfig from pg_proc where oid = 'public.dinner_party_size(text, integer, integer)'::regprocedure), '{}')
    @> array['search_path=public'],
  'S.dinner_party_size', 'dinner_party_size has search_path=public',
  (select array_to_string(proconfig, ',') from pg_proc where oid = 'public.dinner_party_size(text, integer, integer)'::regprocedure));

-- Authenticated can SELECT the masking views (empty is fine; permission must not fail).
select t0130.expect(
  has_table_privilege('authenticated', 'public.trip_members_visible', 'select'),
  'V.trip_members_visible.priv', 'authenticated has SELECT on trip_members_visible');
select t0130.expect(
  has_table_privilege('authenticated', 'public.items_visible', 'select'),
  'V.items_visible.priv', 'authenticated has SELECT on items_visible');

do $$
declare n_members bigint; n_items bigint;
begin
  set local role authenticated;
  select count(*) into n_members from public.trip_members_visible;
  select count(*) into n_items from public.items_visible;
  reset role;
  perform t0130.expect(true, 'V.trip_members_visible.select',
    'SELECT on trip_members_visible as authenticated succeeds (' || n_members::text || ' rows)');
  perform t0130.expect(true, 'V.items_visible.select',
    'SELECT on items_visible as authenticated succeeds (' || n_items::text || ' rows)');
end
$$;

do $$
declare n int;
begin
  select count(*) into n from t0130.results;
  raise notice 'RESULT: ALL % CHECKS PASSED', n;
end
$$;
