-- test_0128.sql: assertions for migration 0128 (preview_by_invite_code returns no postcode), for a THROWAWAY Postgres only.
-- Synthetic data only. NOT RUN YET (the author had no Postgres). Plain psql, no extension, no network.
--
-- APPLY ORDER (the same as for 0127's tests; qa/wbw-block1-v2/apply_all.sh builds the first three steps for 0127 and is hard-wired to it):
--   1. supabase_shim.sql (qa/wbw-block1-v2/), once, on an EMPTY database, as the superuser that will then apply the migrations;
--   2. every supabase/migrations/*.sql of the repo (0001..0126), each in its own transaction (psql -1), in name order;
--   3. 0127 (optional: this test does not depend on it);
--   4. 0128_preview_by_invite_code_no_postcode.sql (psql -1);
--   5. this file. Run it from THIS directory (the \i paths below are relative):
--        psql -X -q -v ON_ERROR_STOP=1 -f test_0128.sql
--      or, with the UNDO round trip (applies the UNDO, shows the old behaviour is back so these tests CAN fail, re-applies 0128):
--        psql -X -q -v ON_ERROR_STOP=1 -v undo_file=0128_UNDO_DO_NOT_APPLY_UNLESS_ROLLING_BACK.sql \
--             -v mig_file=0128_preview_by_invite_code_no_postcode.sql -f test_0128.sql
-- NEVER point this at the live Supabase project. It inserts and deletes rows in public.trips and auth.users (synthetic ids only).
--
-- Every passed check prints one line, "PASS  <id>  <what>" (a NOTICE on stderr); a failed check raises "FAIL  <id>  <what>  (actual: ...)",
-- which stops the script (ON_ERROR_STOP) with a non-zero exit. The last line is "RESULT: ALL <n> CHECKS PASSED".
-- PASS lines, MEASURED on a fresh throwaway database by Systems Administrator on 14 Nov 2026 (my earlier hand count of 55 per role was too low): 187 in the main run (7 S + 3 G + 1 F0 + 87 as anon + 87 as authenticated + 2 COS), printed by the
-- line "RESULT: ALL 187 CHECKS PASSED (main run, 0128 applied)" (the first RESULT line, after the COS checks); 371 with the UNDO round trip (+7 U, +1 R1, +87 +87 for the re-run as both roles, +2 R), printed by the last line "RESULT: ALL 371
-- CHECKS PASSED (including the UNDO round trip)". The counts grow if the database holds other trips that have invite codes (each valid code adds four checks per role).
-- Role switching: `set role anon` / `set role authenticated` at top level; the checks themselves are SECURITY INVOKER functions, so
-- they really run with the API role's privileges (check A.0 / B.0 prove current_user). Result recording goes through a SECURITY DEFINER helper.

\set ON_ERROR_STOP on
\set VERBOSITY terse
\pset pager off
set client_min_messages = notice;
set datestyle = 'ISO, MDY';
\o /dev/null

-- Preconditions: 0128 applied (the function no longer mentions postcode), exactly one such function.
do $$
declare v_n int; v_src text;
begin
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'preview_by_invite_code';
  if v_n <> 1 then
    raise exception 'test_0128.sql: expected exactly one public.preview_by_invite_code, found % (run after the shim and the migrations)', v_n;
  end if;
  select prosrc into v_src from pg_proc where oid = 'public.preview_by_invite_code(text)'::regprocedure;
  if v_src ~* 'postcode' then
    raise exception 'test_0128.sql: the function still mentions postcode: run it after 0128 has been applied';
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Helpers (schema t0128, dropped and recreated on every run; throwaway database only)
-- ---------------------------------------------------------------------------------------------------------------------
drop schema if exists t0128 cascade;
create schema t0128;
create table t0128.results (n serial primary key, id text not null, what text not null);

create function t0128.uid(n int) returns uuid language sql immutable
as $$ select ('00000000-0000-4000-8000-' || lpad((n + 128000)::text, 12, '0'))::uuid $$;
create function t0128.tid(n int) returns uuid language sql immutable
as $$ select ('22222222-0128-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

-- "Sign in" as synthetic user n (null = nobody): the session setting that the shim's auth.uid() reads, as PostgREST sets it on Supabase.
create function t0128.as_user(n int) returns void language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', case when n is null then '' else t0128.uid(n)::text end, false);
  perform set_config('request.jwt.claims', '', false);
end
$$;

create function t0128.expect(p_ok boolean, p_id text, p_what text, p_actual text default null) returns void
language plpgsql security definer
as $$
begin
  if p_ok is true then
    insert into t0128.results (id, what) values (p_id, p_what);
    raise notice 'PASS  %  %', p_id, p_what;
  else
    raise exception 'FAIL  %  %  (actual: %)', p_id, p_what, coalesce(p_actual, 'null or false');
  end if;
end
$$;

create function t0128.expect_eq(p_actual text, p_expected text, p_id text, p_what text) returns void
language plpgsql security definer
as $$
begin
  perform t0128.expect(p_actual is not distinct from p_expected, p_id,
                       p_what || ' [expected: ' || coalesce(p_expected, 'null') || ']', p_actual);
end
$$;

-- run a statement that returns one number with the CURRENT role's privileges: the number as text, or 'denied'
create function t0128.count_or_denied(p_sql text) returns text language plpgsql
as $$
declare v bigint;
begin
  execute p_sql into v;
  return v::text;
exception when insufficient_privilege then
  return 'denied';
end
$$;

-- json_object_keys, sorted, comma-joined; null when the argument is null
create function t0128.keys_of(p_res json) returns text language sql immutable
as $$ select string_agg(k, ',' order by k) from json_object_keys(p_res) k $$;

-- true if the json carries a postcode in ANY way: a key that looks like it, the word anywhere, or the trip's own postcode text anywhere
create function t0128.leaks(p_res json, p_postcode text) returns boolean language sql immutable
as $$
  select coalesce(
    (p_res::text ~* 'post')
    or (p_postcode is not null and replace(upper(p_res::text), ' ', '') like '%' || replace(upper(p_postcode), ' ', '') || '%'),
    false)
$$;

-- what the trip row really holds, by its exact code (as the table owner: an API role cannot read trips)
create function t0128.expected(p_code text) returns jsonb language sql security definer stable
as $$
  select jsonb_build_object('name', t.name, 'start_date', t.start_date, 'end_date', t.end_date,
                            'date_precision', t.date_precision, 'postcode', t.postcode)
  from public.trips t where t.invite_code = p_code
$$;
create function t0128.all_codes() returns setof text language sql security definer stable
as $$ select invite_code from public.trips where invite_code is not null order by invite_code $$;
create function t0128.n_codes() returns int language sql security definer stable
as $$ select count(*)::int from public.trips where invite_code is not null $$;

-- probe inputs: every valid fixture code, spelling variants that must resolve to a fixture code, and inputs that must return null
create table t0128.probe (id int primary key, kind text not null check (kind in ('valid', 'variant', 'unknown')),
                          label text not null, code text, expect_code text);
insert into t0128.probe (id, kind, label, code, expect_code) values
  (1,  'valid',   'PQ234 as issued',                  'PQ234', null),
  (2,  'valid',   'RS567 as issued',                  'RS567', null),
  (3,  'valid',   'TU789 as issued',                  'TU789', null),
  (4,  'valid',   'VW345 as issued',                  'VW345', null),
  (5,  'valid',   'XY678 as issued',                  'XY678', null),
  (6,  'valid',   'BC923 as issued',                  'BC923', null),
  (7,  'valid',   'D4E5F as issued (old code shape)', 'D4E5F', null),
  (11, 'variant', 'lower case',                       'pq234', 'PQ234'),
  (12, 'variant', 'spaces around',                    ' PQ234 ', 'PQ234'),
  (13, 'variant', 'a hyphen inside',                  'PQ-234', 'PQ234'),
  (14, 'variant', 'spaces, hyphens and case mixed',   'p-q 2-3 4', 'PQ234'),
  (15, 'variant', 'a tab inside',                     E'PQ\t234', 'PQ234'),
  (16, 'variant', 'a newline inside',                 E'PQ\n234', 'PQ234'),
  (17, 'variant', 'everything at once',               E'  pq - 234\n', 'PQ234'),
  (18, 'variant', 'old-shape code, lower case, hyphens', 'd4-e5-f', 'D4E5F'),
  (21, 'unknown', 'null',                             null, null),
  (22, 'unknown', 'empty string',                     '', null),
  (23, 'unknown', 'only spaces',                      '   ', null),
  (24, 'unknown', 'only a hyphen',                    '-', null),
  (25, 'unknown', 'hyphens and spaces only',          '--- ---', null),
  (26, 'unknown', 'well formed but never issued',     'ZZ999', null),
  (27, 'unknown', 'one character short',              'PQ23', null),
  (28, 'unknown', 'one character too long',           'PQ2345', null),
  (29, 'unknown', 'an underscore is not stripped',    'PQ_234', null),
  (30, 'unknown', 'a dot is not stripped',            'PQ.234', null),
  (31, 'unknown', 'trailing punctuation',             'PQ234!', null),
  (32, 'unknown', 'SQL-looking text',                 $q$' or 1=1 --$q$, null),
  (33, 'unknown', '20000 digits',                     repeat('9', 20000), null),
  (34, 'unknown', 'a percent sign is not a pattern',  'PQ%', null),
  (35, 'unknown', 'an underscore is not a pattern',   'P_234', null);
grant select on t0128.probe to public;

-- snapshots of what the function returns for every probe, and of its catalog facts, per phase (new1 = 0128 as applied)
create table t0128.snap (phase text not null, probe_id int not null, res jsonb, keys text[], primary key (phase, probe_id));
create function t0128.take(p_phase text) returns int language plpgsql
as $$
declare r record; j json; n int := 0;
begin
  for r in select id, code from t0128.probe order by id loop
    j := public.preview_by_invite_code(r.code);
    insert into t0128.snap (phase, probe_id, res, keys) values (p_phase, r.id, j::jsonb, array(select json_object_keys(j)));
    n := n + 1;
  end loop;
  return n;
end
$$;
create table t0128.meta (phase text primary key, acl text, owner oid, cmt text, src text);
create function t0128.take_meta(p_phase text) returns void language sql
as $$
  insert into t0128.meta (phase, acl, owner, cmt, src)
  select p_phase, p.proacl::text, p.proowner, obj_description(p.oid, 'pg_proc'), p.prosrc
  from pg_proc p where p.oid = 'public.preview_by_invite_code(text)'::regprocedure
$$;

-- The whole battery, run with whatever role the session has at that moment (security invoker).
create function t0128.check_all(p_role text, p_tag text) returns void language plpgsql
as $$
declare
  r record; v_res json; v_exp jsonb; v_cmp json; n int := 0; v_keys text;
  c_keys constant text := 'date_precision,end_date,name,start_date';
begin
  perform t0128.expect(current_user = p_role, p_tag || '.0', 'the checks run as role ' || p_role || ' (current_user is ' || current_user || ')', current_user);

  -- 1. EVERY valid code in the database (the fixture and anything else that has a code), called directly by this role
  for r in select c as code from t0128.all_codes() c loop
    v_res := public.preview_by_invite_code(r.code);
    v_exp := t0128.expected(r.code);
    v_keys := t0128.keys_of(v_res);
    perform t0128.expect(v_keys = c_keys, p_tag || '.K.' || r.code,
      'as ' || p_role || ': code ' || r.code || ' returns json whose key set is EXACTLY {name, start_date, end_date, date_precision}', v_keys);
    perform t0128.expect(not exists (select 1 from json_object_keys(v_res) k where k = 'postcode') and not t0128.leaks(v_res, v_exp->>'postcode'),
      p_tag || '.NOPC.' || r.code,
      'as ' || p_role || ': code ' || r.code || ' returns NO postcode (json_object_keys has no postcode, and the trip''s postcode text is nowhere in the json)', v_res::text);
    perform t0128.expect(
      (v_res->>'name') is not distinct from (v_exp->>'name')
      and (v_res->>'start_date') is not distinct from (v_exp->>'start_date')
      and (v_res->>'end_date') is not distinct from (v_exp->>'end_date')
      and (v_res->>'date_precision') is not distinct from (v_exp->>'date_precision'),
      p_tag || '.V.' || r.code, 'as ' || p_role || ': code ' || r.code || ': name, start_date, end_date and date_precision equal the trip''s own values', v_res::text);
    perform t0128.expect(
      json_typeof(v_res->'name') = 'string' and json_typeof(v_res->'date_precision') = 'string'
      and json_typeof(v_res->'start_date') = case when v_exp->>'start_date' is null then 'null' else 'string' end
      and json_typeof(v_res->'end_date') = case when v_exp->>'end_date' is null then 'null' else 'string' end,
      p_tag || '.T.' || r.code, 'as ' || p_role || ': code ' || r.code || ': value types are string, string-or-null, string-or-null, string (as before)', v_res::text);
    n := n + 1;
  end loop;
  perform t0128.expect(n = t0128.n_codes() and n >= 7, p_tag || '.N',
    'as ' || p_role || ': ' || n || ' valid codes were called = every trip that has an invite code in the database (at least the 7 fixture trips)', n::text);

  -- 2. spellings that normalise to a valid code resolve exactly as before (same lookup)
  for r in select * from t0128.probe where kind = 'variant' order by id loop
    v_res := public.preview_by_invite_code(r.code);
    v_cmp := public.preview_by_invite_code(r.expect_code);
    perform t0128.expect(v_res is not null and v_res::jsonb = v_cmp::jsonb and t0128.keys_of(v_res) = c_keys, p_tag || '.VAR.' || r.id,
      'as ' || p_role || ': ' || r.label || ' resolves to the same trip as ' || r.expect_code || ', with the same four keys', v_res::text);
  end loop;

  -- 3. unknown or malformed input returns null, as before
  for r in select * from t0128.probe where kind = 'unknown' order by id loop
    v_res := public.preview_by_invite_code(r.code);
    perform t0128.expect(v_res is null, p_tag || '.UNK.' || r.id, 'as ' || p_role || ': ' || r.label || ' returns null', v_res::text);
  end loop;

  -- 4. no other road to trips.postcode for a plain role in this change: the table itself is closed (RLS / privileges)
  perform t0128.expect(t0128.count_or_denied('select count(*) from public.trips') in ('denied', '0'), p_tag || '.TBL1',
    'as ' || p_role || ': a direct select on public.trips sees no row (or is denied)', t0128.count_or_denied('select count(*) from public.trips'));
  perform t0128.expect(t0128.count_or_denied('select count(postcode) from public.trips') in ('denied', '0'), p_tag || '.TBL2',
    'as ' || p_role || ': a direct select of trips.postcode sees nothing (or is denied)', t0128.count_or_denied('select count(postcode) from public.trips'));
end
$$;

grant usage on schema t0128 to public;
grant execute on all functions in schema t0128 to public;

-- ---------------------------------------------------------------------------------------------------------------------
-- Synthetic seed: 3 users, 7 trips with codes and postcodes (one without a postcode, one with an awkward name, one old-shape code)
-- ---------------------------------------------------------------------------------------------------------------------
delete from public.trips where id in (select t0128.tid(g) from generate_series(1, 7) g);
delete from auth.users where id in (select t0128.uid(g) from generate_series(1, 3) g);
insert into auth.users (id, email)
  select t0128.uid(g), 'synthetic-0128-user-' || g || '@example.invalid' from generate_series(1, 3) g;
insert into public.trips (id, name, created_by, invite_code, start_date, end_date, date_precision, postcode) values
  (t0128.tid(1), 'Synthetic trip one',                   t0128.uid(1), 'PQ234', date '2027-05-01', date '2027-05-04', 'day',   'ZQ1 1AA'),
  (t0128.tid(2), 'Synthetic trip two, no dates',         t0128.uid(1), 'RS567', null,              null,              'day',   'ZQ2 2BB'),
  (t0128.tid(3), 'Synthetic trip three, month only',     t0128.uid(2), 'TU789', date '2027-06-01', null,              'month', 'ZQ3 3CC'),
  (t0128.tid(4), 'Synthetic trip four, a whole year',    t0128.uid(2), 'VW345', date '2027-01-01', date '2027-12-31', 'year',  'zq4  4dd'),
  (t0128.tid(5), 'Synthetic trip five, no location',     t0128.uid(3), 'XY678', date '2027-07-10', date '2027-07-12', 'day',   null),   -- fix 13 Nov 2026: this name used to say "no postcode"; the leak check searches the whole json for "post", so the NAME itself tripped A.NOPC.XY678 (a test bug, not a leak)
  (t0128.tid(6), E'Jo''s 40th - "quoted" \\ back 100% <b>x</b>', t0128.uid(3), 'BC923', date '2027-08-01', date '2027-08-03', 'day', 'ZQ6 6FF'),
  (t0128.tid(7), 'Synthetic trip seven, old code shape', t0128.uid(1), 'D4E5F', date '2027-09-01', date '2027-09-02', 'day',   'ZQ7 7GG');

-- Fixture guard (added 13 Nov 2026): t0128.leaks() looks for "post" anywhere in the json text, so no fixture trip NAME may contain it; a name that does would be reported as a leak.
select t0128.expect(not exists (select 1 from public.trips t where t.id in (select t0128.tid(g) from generate_series(1, 7) g) and t.name ~* 'post'),
  'F0', 'no fixture trip name contains "post" (the leak check searches the whole json text for it, so such a name would be reported as a leak)');

-- ---------------------------------------------------------------------------------------------------------------------
-- S: the function as the catalog sees it (as the superuser)
-- ---------------------------------------------------------------------------------------------------------------------
select t0128.expect((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'public' and p.proname = 'preview_by_invite_code') = 1,
  'S1', 'exactly one function named public.preview_by_invite_code exists (create or replace replaced it; no overload was created)');
select t0128.expect(not exists (
    select 1 from t0128.probe where kind = 'unknown'
      and upper(regexp_replace(coalesce(code, ''), '[\s-]', '', 'g')) in (select invite_code from public.trips where invite_code is not null)),
  'S2', 'fixture sanity: none of the "unknown" probe inputs is a real code in this database');
select t0128.expect((select p.pronargs = 1 and p.proargtypes[0] = 'text'::regtype::oid and p.proargnames = array['p_code']
                            and p.prorettype = 'json'::regtype and not p.proretset and not p.proisstrict
                            and p.provolatile = 's' and p.prosecdef
                            and p.prolang = (select oid from pg_language where lanname = 'sql')
                     from pg_proc p where p.oid = 'public.preview_by_invite_code(text)'::regprocedure),
  'S3', 'signature and properties as in 0074: (p_code text) returns json, language sql, security definer, stable, not strict, not set-returning');
select t0128.expect((select array_to_string(proconfig, ';') ~ '^search_path=public, ?pg_temp$' from pg_proc where oid = 'public.preview_by_invite_code(text)'::regprocedure),
  'S4', 'search_path is set to public, pg_temp (pg_temp last), and nothing else is configured',
  (select array_to_string(proconfig, ';') from pg_proc where oid = 'public.preview_by_invite_code(text)'::regprocedure));
select t0128.expect((select p.proowner = c.relowner from pg_proc p, pg_class c
                     where p.oid = 'public.preview_by_invite_code(text)'::regprocedure and c.oid = 'public.trips'::regclass),
  'S5', 'the function is owned by the owner of public.trips (so the security definer function can read trips although the API roles cannot)');
select t0128.expect((select prosrc !~* 'post' from pg_proc where oid = 'public.preview_by_invite_code(text)'::regprocedure),
  'S6', 'the function source contains no postcode (nor any "post...") at all');
select t0128.expect((select obj_description(oid, 'pg_proc') ~* 'name' and obj_description(oid, 'pg_proc') ~* 'never[^.]*postcode'
                     from pg_proc where oid = 'public.preview_by_invite_code(text)'::regprocedure),
  'S7', 'the function has a catalog comment that says what it returns and that it never returns the postcode');

-- ---------------------------------------------------------------------------------------------------------------------
-- G: grants (0074 l.312 and the default privileges that Supabase adds; the shim reproduces them)
-- ---------------------------------------------------------------------------------------------------------------------
select t0128.expect(has_function_privilege('anon', 'public.preview_by_invite_code(text)', 'EXECUTE')
                and has_function_privilege('authenticated', 'public.preview_by_invite_code(text)', 'EXECUTE'),
  'G1', 'anon and authenticated can EXECUTE preview_by_invite_code(text)');
select t0128.expect(
  (select string_agg(g, ',' order by g) from (
      select distinct case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as g
      from pg_proc p, lateral aclexplode(p.proacl) a
      where p.oid = 'public.preview_by_invite_code(text)'::regprocedure and a.privilege_type = 'EXECUTE') s)
  is not distinct from
  (select string_agg(g, ',' order by g) from (
      select unnest(array['PUBLIC', 'anon', 'authenticated', 'service_role', pg_get_userbyid(p.proowner)]) as g
      from pg_proc p where p.oid = 'public.preview_by_invite_code(text)'::regprocedure) s2),
  'G2', 'the EXECUTE grantees are exactly what 0074 l.312 + Postgres''s default PUBLIC execute + the shim''s default privileges (anon, authenticated, service_role) + the owner give: nothing added, nothing removed');
select t0128.expect(not exists (
    select 1 from pg_proc p, lateral aclexplode(p.proacl) a
    where p.oid = 'public.preview_by_invite_code(text)'::regprocedure and a.privilege_type <> 'EXECUTE'),
  'G3', 'the function ACL holds no privilege other than EXECUTE');
do $$
begin
  raise notice 'INFO  G4  PUBLIC can execute preview_by_invite_code: % (0074 never revoked it and 0128 does not touch it; the live value is UNKNOWN: compare proacl before and after applying)',
    exists (select 1 from pg_proc p, lateral aclexplode(p.proacl) a where p.oid = 'public.preview_by_invite_code(text)'::regprocedure
            and a.grantee = 0 and a.privilege_type = 'EXECUTE');
  raise notice 'INFO  G4  proacl = %', (select proacl::text from pg_proc where oid = 'public.preview_by_invite_code(text)'::regprocedure);
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- A: as anon (SET ROLE anon), no signed-in user.   B: as authenticated, a signed-in user who is a member of nothing.
-- ---------------------------------------------------------------------------------------------------------------------
select t0128.as_user(null);
set role anon;
select t0128.check_all('anon', 'A');
reset role;

select t0128.as_user(3);
set role authenticated;
select t0128.check_all('authenticated', 'B');
reset role;

-- ---------------------------------------------------------------------------------------------------------------------
-- COS: THE TEST CHIEF OF STAFF ASKED FOR. A fixture of several trips with postcodes; a direct call with the public (anon) role for
-- EVERY valid fixture code returns no postcode. (A.NOPC.<code> above is the same check, one line per code; this is the one-line summary.)
-- ---------------------------------------------------------------------------------------------------------------------
select t0128.as_user(null);
set role anon;
select t0128.expect(
  (select count(*) from t0128.probe p where p.kind = 'valid'
     and not t0128.leaks(public.preview_by_invite_code(p.code), t0128.expected(p.code)->>'postcode'))
  = (select count(*) from t0128.probe where kind = 'valid')
  and (select count(*) from t0128.probe p where p.kind = 'valid' and t0128.expected(p.code)->>'postcode' is not null) >= 6,
  'COS', 'as anon, a direct call for EVERY valid fixture code (7 trips, 6 of them with a postcode) returns no postcode, under any key');
reset role;

-- a second direct route for the same fact: the postcode of every fixture trip, read through the function, is null
select t0128.as_user(null);
set role anon;
select t0128.expect(not exists (select 1 from t0128.probe p where p.kind = 'valid' and (public.preview_by_invite_code(p.code)::jsonb) ? 'postcode'),
  'COS2', 'as anon, the jsonb "has key postcode" operator is false for every valid fixture code');
reset role;

-- INFO: other anon-callable functions that mention postcode (NOT part of 0128; a pointer for a human, not a finding)
do $$
declare r record; n int := 0;
begin
  for r in select p.oid::regprocedure::text as sig
           from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
           where ns.nspname = 'public' and p.prosecdef and p.prosrc ~* 'postcode'
             and p.oid <> 'public.preview_by_invite_code(text)'::regprocedure
             and has_function_privilege('anon', p.oid, 'EXECUTE')
           order by 1
  loop
    n := n + 1;
    raise notice 'INFO  X1  anon-executable security definer function that mentions postcode (not changed by 0128; look at it by hand): %', r.sig;
  end loop;
  raise notice 'INFO  X1  % such function(s). Most are create/update/clone RPCs that raise "not authenticated" for anon: this list is a pointer, not a finding.', n;
end
$$;

-- Snapshot of 0128 as applied (used by the round trip below).
select t0128.take('new1');
select t0128.take_meta('new1');

do $$
declare n int;
begin
  select count(*) into n from t0128.results;
  raise notice 'RESULT: ALL % CHECKS PASSED (main run, 0128 applied)', n;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Optional: UNDO round trip. Only when psql is given -v undo_file=<path> (and -v mig_file=<path> for the re-apply).
-- Proves: the checks above CAN fail (the old function leaks), the new function differs from the old ONLY by the postcode (same keys, same
-- values, same order, same nulls for unknown codes), the ACL and owner are unchanged by either direction, the comment comes and goes.
-- ---------------------------------------------------------------------------------------------------------------------
\if :{?undo_file}
\echo 'UNDO round trip: applying the UNDO file'
begin;
\i :undo_file
commit;
select t0128.take('old');
select t0128.take_meta('old');
select t0128.expect((select src ~* 'postcode' from t0128.meta where phase = 'old'), 'U1', 'after UNDO: the function source mentions postcode again (the UNDO took effect)');
select t0128.expect(
  (select count(*) from t0128.snap s join t0128.probe p on p.id = s.probe_id
    where s.phase = 'old' and p.kind = 'valid' and t0128.leaks(s.res::json, t0128.expected(p.code)->>'postcode'))
  = (select count(*) from t0128.probe where kind = 'valid'),
  'U2', 'after UNDO: the leak detector used by the checks above flags the OLD function for every valid fixture code (so those checks can fail)');
select t0128.expect(
  (select count(*) from t0128.snap s join t0128.probe p on p.id = s.probe_id
    where s.phase = 'old' and p.kind = 'valid' and t0128.keys_of(s.res::json) = 'date_precision,end_date,name,postcode,start_date')
  = (select count(*) from t0128.probe where kind = 'valid'),
  'U3', 'after UNDO: the old function returns five keys, including postcode, for every valid fixture code');
select t0128.expect(
  (select count(*) from t0128.snap o join t0128.snap n on n.probe_id = o.probe_id and n.phase = 'new1' where o.phase = 'old')
  = (select count(*) from t0128.probe)
  and not exists (select 1 from t0128.snap o join t0128.snap n on n.probe_id = o.probe_id and n.phase = 'new1'
                  where o.phase = 'old' and (o.res - 'postcode') is distinct from n.res),
  'U4', 'for every probe (valid, spelling variant, unknown): new result = old result minus the postcode key; same names, same values, same types, same null for unknown codes');
select t0128.expect(not exists (select 1 from t0128.snap o join t0128.snap n on n.probe_id = o.probe_id and n.phase = 'new1'
                                where o.phase = 'old' and array_remove(o.keys, 'postcode') is distinct from n.keys),
  'U5', 'the key ORDER is also unchanged: the new keys are the old keys in the same order, minus postcode');
select t0128.expect((select o.acl is not distinct from n.acl and o.owner = n.owner
                     from t0128.meta o, t0128.meta n where o.phase = 'old' and n.phase = 'new1'),
  'U6', 'the function ACL (proacl) and owner are identical with 0128 applied and with the UNDO applied: create or replace changes neither');
select t0128.expect((select o.cmt is null and n.cmt is not null from t0128.meta o, t0128.meta n where o.phase = 'old' and n.phase = 'new1'),
  'U7', 'the catalog comment exists with 0128 and is gone after the UNDO (0074 left the function without one)');

\if :{?mig_file}
\echo 'UNDO round trip: re-applying 0128'
begin;
\i :mig_file
commit;
select t0128.take('new2');
select t0128.take_meta('new2');
select t0128.expect((select src !~* 'post' from t0128.meta where phase = 'new2'), 'R1', 'after re-applying 0128: the source mentions no postcode again (0128 applies cleanly on top of the old definition)');
select t0128.as_user(null);
set role anon;
select t0128.check_all('anon', 'RA');
reset role;
select t0128.as_user(3);
set role authenticated;
select t0128.check_all('authenticated', 'RB');
reset role;
select t0128.expect(
  (select count(*) from t0128.snap a join t0128.snap b on b.probe_id = a.probe_id and b.phase = 'new2' where a.phase = 'new1') = (select count(*) from t0128.probe)
  and not exists (select 1 from t0128.snap a join t0128.snap b on b.probe_id = a.probe_id and b.phase = 'new2'
                  where a.phase = 'new1' and (a.res is distinct from b.res or a.keys is distinct from b.keys)),
  'R2', 'after UNDO and re-apply: every probe returns exactly what it returned after the first apply (values and key order)');
select t0128.expect((select a.acl is not distinct from b.acl and a.owner = b.owner and a.cmt is not distinct from b.cmt and a.src = b.src
                     from t0128.meta a, t0128.meta b where a.phase = 'new1' and b.phase = 'new2'),
  'R3', 'after UNDO and re-apply: ACL, owner, comment and source equal those after the first apply (0128 can be applied twice; the round trip is clean)');
\endif
do $$
declare n int;
begin
  select count(*) into n from t0128.results;
  raise notice 'RESULT: ALL % CHECKS PASSED (including the UNDO round trip)', n;
end
$$;
\endif
\o
