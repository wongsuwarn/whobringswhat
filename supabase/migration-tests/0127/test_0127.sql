-- test_0127.sql: assertions for 0127 v3.1, for a THROWAWAY Postgres only. Synthetic data only. NOT RUN YET (the author had no Postgres).
-- Run by apply_all.sh AFTER: supabase_shim.sql, migrations 0001..0126, the pre-0127 fingerprint (see below) and 0127 v3.1. Plain psql;
-- every check is one `select t0127.expect...` or a DO block; a failed check raises an exception ("FAIL ..."), which stops the script
-- (ON_ERROR_STOP) with a non-zero exit. Every passed check prints one line: "PASS  <id>  <what>" (a NOTICE on stderr). The last line
-- is "RESULT: ALL <n> CHECKS PASSED".
-- Two modes besides the main run:
--   psql -v fp_pre=1 -f test_0127.sql     takes the FINGERPRINTS BEFORE 0127 is applied, then quits. apply_all.sh does this. Without them
--                                         the checks A1, A2, A3 and U6 print a skip notice (they compare against them). Two fingerprints:
--                                         t0127_fp.pre = schema public, every function (body hash, security definer flag, settings, ACL,
--                                         owner, result, arguments) and invite_code_attempts (columns with their ACLs, table flags, ACL, owner,
--                                         policies in full); t0127_fp.pre_focus = the same facts, one row per (object, property), for
--                                         invite_code_attempts (relrowsecurity, relforcerowsecurity, relacl, owner, policies, attacl of every
--                                         column) and for record_invite_code_attempt, resolve_invite_code, join_trip_via_code,
--                                         invite_code_attempt_gate, join_trip_member_internal (proacl, owner, prosecdef, proconfig,
--                                         md5(prosrc), volatility, result, arguments). The main run takes t0127_fp.post_focus (right after
--                                         0127 v3.1 is applied) for the comparison after UNDO and re-apply (U7).
--   psql -v undo_file=... -v mig_file=... -f test_0127.sql   main run plus the UNDO round trip at the end.
-- The UNDO round trip applies UNDO, shows the old behaviour is back (which also proves these tests CAN fail), compares the fingerprints
-- with the ones taken before 0127 (function bodies equal byte for byte, by hash; same settings, ACLs, owners, table flags, column ACLs,
-- policies; U6 and one PASS line per property in U6.f.n), then re-applies 0127 v3.1 and compares again (U7).
-- New in v3.1: T11a/T11e-g (the sent code is in no query), D1-D10 and T15 (differential: v3's join body, kept here as a test-only
-- function t0127.join_v3, against v3.1's, case by case), the same-string restoration test T15, the plan inspection P1-P5, the focus
-- fingerprints A3, U6.f.n, U7. The rotation/join race is NOT in this file: manual two-session procedure, TEST-PLAN.md section D.
-- The concurrency tests are NOT in this file: they need two sessions at once, so apply_all.sh runs them (see TEST-PLAN.md section C).
-- Role switching: `set role authenticated` / `anon` inside the session; the "signed-in user" is set with a session setting that the shim's
-- auth.uid() reads (request.jwt.claim.sub), as PostgREST does on Supabase.

\set ON_ERROR_STOP on
\set VERBOSITY terse
\pset pager off
set client_min_messages = notice;

\if :{?fp_pre}
create schema if not exists t0127_fp;
drop table if exists t0127_fp.pre;
create or replace function t0127_fp.snapshot() returns table (k text, v text) language sql stable as $fp$
  select 'function ' || p.proname || ' #' || p.oid::text,
         concat_ws(' | ', md5(p.prosrc), p.prosecdef::text, coalesce(p.proconfig::text, '-'), coalesce(p.proacl::text, '-'),
                   pg_get_userbyid(p.proowner), p.provolatile::text, pg_get_function_result(p.oid), pg_get_function_arguments(p.oid))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
  union all
  select 'column invite_code_attempts.' || a.attname,
         format_type(a.atttypid, a.atttypmod) || ' | ' || a.attnotnull::text || ' | ' || coalesce(a.attacl::text, '-')
  from pg_attribute a
  where a.attrelid = 'public.invite_code_attempts'::regclass and a.attnum > 0 and not a.attisdropped
  union all
  select 'table invite_code_attempts',
         concat_ws(' | ', c.relrowsecurity::text, c.relforcerowsecurity::text, coalesce(c.relacl::text, '-'), pg_get_userbyid(c.relowner))
  from pg_class c where c.oid = 'public.invite_code_attempts'::regclass
  union all
  select 'policy ' || p.policyname,
         concat_ws(' ; ', p.permissive, p.roles::text, p.cmd, coalesce(p.qual, '-'), coalesce(p.with_check, '-'))
  from pg_policies p where p.schemaname = 'public' and p.tablename = 'invite_code_attempts'
$fp$;
create table t0127_fp.pre as select * from t0127_fp.snapshot();
-- The focus fingerprint: one row per (object, property), so a difference names the property. invite_code_attempts: relrowsecurity,
-- relforcerowsecurity, table ACL (relacl), owner, policies (pg_policies, in full), column ACLs (pg_attribute.attacl, one row per column).
-- The five functions (the three replaced, the gate and the shared join body): proacl, owner, prosecdef, proconfig (the search_path),
-- md5(prosrc), plus volatility, result type and argument list (signature and return shape).
create or replace function t0127_fp.focus() returns table (obj text, prop text, val text) language sql stable as $fp$
  select 'table invite_code_attempts'::text, p.prop, p.val
  from pg_class c,
       lateral (values ('relrowsecurity', c.relrowsecurity::text),
                       ('relforcerowsecurity', c.relforcerowsecurity::text),
                       ('relacl', coalesce(c.relacl::text, '-')),
                       ('owner', pg_get_userbyid(c.relowner)::text)) p(prop, val)
  where c.oid = 'public.invite_code_attempts'::regclass
  union all
  select 'table invite_code_attempts', 'policies',
         coalesce((select string_agg(concat_ws(' ; ', pp.policyname, pp.permissive, pp.roles::text, pp.cmd, coalesce(pp.qual, '-'),
                                               coalesce(pp.with_check, '-')), ' || ' order by pp.policyname)
                   from pg_policies pp where pp.schemaname = 'public' and pp.tablename = 'invite_code_attempts'), '(none)')
  union all
  select 'column invite_code_attempts.' || a.attname, 'attacl', coalesce(a.attacl::text, '-')
  from pg_attribute a
  where a.attrelid = 'public.invite_code_attempts'::regclass and a.attnum > 0 and not a.attisdropped
  union all
  select 'function ' || s.sig, x.prop, x.val
  from unnest(array['public.record_invite_code_attempt(boolean)', 'public.resolve_invite_code(text)',
                    'public.join_trip_via_code(text, uuid, text)', 'public.invite_code_attempt_gate()',
                    'public.join_trip_member_internal(uuid, uuid, text)']) s(sig)
  join pg_proc p on p.oid = to_regprocedure(s.sig)
  cross join lateral (values ('proacl', coalesce(p.proacl::text, '-')),
                             ('owner', pg_get_userbyid(p.proowner)::text),
                             ('prosecdef', p.prosecdef::text),
                             ('proconfig', coalesce(p.proconfig::text, '-')),
                             ('md5(prosrc)', md5(p.prosrc)),
                             ('volatility', p.provolatile::text),
                             ('result', pg_get_function_result(p.oid)::text),
                             ('arguments', pg_get_function_arguments(p.oid)::text)) x(prop, val)
$fp$;
drop table if exists t0127_fp.pre_focus;
create table t0127_fp.pre_focus as select * from t0127_fp.focus();
select 'test_0127.sql: pre-0127 fingerprints stored (' || (select count(*) from t0127_fp.pre) || ' rows; focus ' || (select count(*) from t0127_fp.pre_focus) || ' rows)' as fingerprint;
\q
\endif

\o /dev/null

-- Preconditions: v3 applied (the three new columns exist) on top of the shim and all repo migrations.
do $$
begin
  if to_regclass('public.invite_code_attempts') is null
     or (select count(*) from pg_attribute where attrelid = 'public.invite_code_attempts'::regclass
         and attname in ('resolved_trip_id', 'resolved_at', 'resolved_code') and not attisdropped) <> 3 then
    raise exception 'test_0127.sql: run it after the shim, migrations 0001..0126 and 0127 v3 (a resolved_* column is missing)';
  end if;
end
$$;

-- The state right after 0127 v3.1 was applied, for the comparison after UNDO and re-apply (U7). Skipped when there is no pre-0127 fingerprint.
do $$
begin
  if to_regprocedure('t0127_fp.focus()') is not null then
    execute 'drop table if exists t0127_fp.post_focus';
    execute 'create table t0127_fp.post_focus as select * from t0127_fp.focus()';
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Helpers (schema t0127, dropped and recreated on every run; throwaway database only)
-- ---------------------------------------------------------------------------------------------------------------------
drop schema if exists t0127 cascade;
create schema t0127;
create table t0127.results (n serial primary key, id text not null, what text not null);

create function t0127.uid(n int) returns uuid language sql immutable
as $$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function t0127.tid(n int) returns uuid language sql immutable
as $$ select ('11111111-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

-- "Sign in" as synthetic user n (null = nobody). Session-level setting, like PostgREST's request.jwt.claim.sub.
create function t0127.as_user(n int) returns void language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', case when n is null then '' else t0127.uid(n)::text end, false);
  perform set_config('request.jwt.claims', '', false);
end
$$;

create function t0127.expect(p_ok boolean, p_id text, p_what text, p_actual text default null) returns void
language plpgsql security definer
as $$
begin
  if p_ok is true then
    insert into t0127.results (id, what) values (p_id, p_what);
    raise notice 'PASS  %  %', p_id, p_what;
  else
    raise exception 'FAIL  %  %  (actual: %)', p_id, p_what, coalesce(p_actual, 'null or false');
  end if;
end
$$;

create function t0127.expect_eq(p_actual text, p_expected text, p_id text, p_what text) returns void
language plpgsql security definer
as $$
begin
  perform t0127.expect(p_actual is not distinct from p_expected, p_id,
                       p_what || ' [expected: ' || coalesce(p_expected, 'null') || ']', p_actual);
end
$$;

-- resolve_invite_code as user n; returns its status
create function t0127.status(n int, p_code text) returns text language plpgsql
as $$
begin
  perform t0127.as_user(n);
  return (public.resolve_invite_code(p_code))->>'status';
end
$$;

-- join_trip_via_code as user n; returns 'OK' or '<message> | <sqlstate>'
create function t0127.try_join(n int, p_code text) returns text language plpgsql
as $$
begin
  perform t0127.as_user(n);
  begin
    perform public.join_trip_via_code(p_code, null, 'Synthetic ' || n);
    return 'OK';
  exception when others then
    return sqlerrm || ' | ' || sqlstate;
  end;
end
$$;

-- run any statement with the CURRENT role's privileges; 'denied' if it fails with insufficient_privilege, 'NOT DENIED' if it succeeds
-- (its effect is rolled back), or the other error otherwise
create function t0127.denied(p_sql text) returns text language plpgsql
as $$
begin
  begin
    execute p_sql;
    raise exception using errcode = 'XX999', message = 'statement was not denied';
  exception
    when insufficient_privilege then return 'denied';
    when sqlstate 'XX999' then return 'NOT DENIED';
    when others then return 'other error: ' || sqlstate || ' ' || sqlerrm;
  end;
end
$$;

-- run a statement; 'OK' or '<message> | <sqlstate>'
create function t0127.err(p_sql text) returns text language plpgsql
as $$
begin
  begin
    execute p_sql;
    return 'OK';
  exception when others then
    return sqlerrm || ' | ' || sqlstate;
  end;
end
$$;

-- the real rotate_invite_code as owner n of trip k; returns the new code
create function t0127.rotate(n int, trip int) returns text language plpgsql
as $$
begin
  perform t0127.as_user(n);
  return (public.rotate_invite_code(t0127.tid(trip)))->>'invite_code';
end
$$;

create table t0127.kv (k text primary key, v text);

-- Fingerprint comparison (needs t0127_fp.pre, taken before 0127 was applied). Returns the keys that differ from it, or a marker.
create function t0127.fp_changed(p_prefix text) returns text language plpgsql
as $$
declare r text;
begin
  if to_regclass('t0127_fp.pre') is null then return 'no-pre-fingerprint'; end if;
  execute $q$
    select coalesce(string_agg(case when k like 'function %' then regexp_replace(k, '^function (\S+) #\d+$', '\1') else k end, ', ' order by k), '')
    from (select coalesce(a.k, b.k) as k
          from t0127_fp.pre a full join t0127_fp.snapshot() b on a.k = b.k
          where a.v is distinct from b.v) d
    where k like $1 || '%'
  $q$ into r using p_prefix;
  return r;
end
$$;

create function t0127.fp_expect(p_prefix text, p_expected text, p_id text, p_what text) returns void language plpgsql
as $$
declare got text := t0127.fp_changed(p_prefix);
begin
  if got = 'no-pre-fingerprint' then
    raise notice 'SKIP  %  %  (no t0127_fp.pre: run apply_all.sh, or psql -v fp_pre=1 -f test_0127.sql BEFORE applying 0127)', p_id, p_what;
  else
    perform t0127.expect_eq(got, p_expected, p_id, p_what);
  end if;
end
$$;

-- Focus fingerprint comparison. p_base = 'pre_focus' (before 0127) or 'post_focus' (right after v3.1 was applied). Returns the
-- '<object> <property>' pairs that differ (in C collation order), or 'no-fingerprint'.
create function t0127.focus_diff(p_base text) returns text language plpgsql
as $$
declare r text;
begin
  if to_regclass('t0127_fp.' || p_base) is null or to_regprocedure('t0127_fp.focus()') is null then return 'no-fingerprint'; end if;
  execute format($q$
    select coalesce(string_agg(d.obj || ' ' || d.prop, ', ' order by d.obj collate "C", d.prop collate "C"), '')
    from (select coalesce(a.obj, b.obj) as obj, coalesce(a.prop, b.prop) as prop
          from t0127_fp.%I a full join t0127_fp.focus() b on a.obj = b.obj and a.prop = b.prop
          where a.val is distinct from b.val) d
  $q$, p_base) into r;
  return r;
end
$$;

create function t0127.focus_expect(p_base text, p_expected text, p_id text, p_what text) returns void language plpgsql
as $$
declare got text := t0127.focus_diff(p_base);
begin
  if got = 'no-fingerprint' then
    raise notice 'SKIP  %  %  (no t0127_fp fingerprint: run apply_all.sh, or psql -v fp_pre=1 -f test_0127.sql BEFORE applying 0127)', p_id, p_what;
  else
    perform t0127.expect_eq(got, p_expected, p_id, p_what);
  end if;
end
$$;

-- one PASS line per (object, property) of the base fingerprint: the current value equals the stored one
create function t0127.focus_each(p_base text, p_id text, p_what text) returns void language plpgsql
as $$
declare r record; n int := 0;
begin
  if t0127.focus_diff(p_base) = 'no-fingerprint' then
    raise notice 'SKIP  %  %  (no t0127_fp fingerprint)', p_id, p_what;
    return;
  end if;
  for r in execute format($q$
      select a.obj, a.prop, (b.val is not distinct from a.val) as same
      from t0127_fp.%I a left join t0127_fp.focus() b on a.obj = b.obj and a.prop = b.prop
      order by a.obj collate "C", a.prop collate "C"
    $q$, p_base) loop
    n := n + 1;
    perform t0127.expect(r.same, p_id || '.' || n, p_what || ': ' || r.obj || ' / ' || r.prop);
  end loop;
end
$$;

-- v3's join_trip_via_code body, VERBATIM, as a test-only function (name t0127.join_v3). v3.1's real function is compared with it case
-- by case (D1-D10, T15): same result text and SQLSTATE, and for a success the same returned row. static_check.py checks that this
-- body equals the body in the v3 migration file.
create function t0127.join_v3(p_code text, p_member_id uuid default null, p_display_name text default null)
returns public.trip_members
language plpgsql
security definer
set search_path = public, pg_temp
as $v3$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select t.id into v_trip_id
  from invite_code_attempts a
  join trips t on t.id = a.resolved_trip_id
  where a.user_id = auth.uid()
    and a.resolved_at > now() - interval '24 hours'
    and a.resolved_code = v_code
    and t.invite_code = a.resolved_code;
  if v_trip_id is null then raise exception 'invalid invite code'; end if;

  return join_trip_member_internal(v_trip_id, p_member_id, p_display_name);
end;
$v3$;

-- v3's function as user n; returns 'OK' or '<message> | <sqlstate>' (like t0127.try_join, which calls the real v3.1 function)
create function t0127.try_join_v3(n int, p_code text) returns text language plpgsql
as $$
begin
  perform t0127.as_user(n);
  begin
    perform t0127.join_v3(p_code, null, 'Synthetic ' || n);
    return 'OK';
  exception when others then
    return sqlerrm || ' | ' || sqlstate;
  end;
end
$$;

-- differential check: v3 first, then v3.1, same account, same code. Both must give the same text, and it must be the expected one.
-- (For a success v3 creates the membership and v3.1 then returns the existing one: v3.1 must still get through its own checks.)
create function t0127.d(n int, p_code text, p_expected text, p_id text, p_what text) returns void language plpgsql
as $$
declare a text; b text;
begin
  a := t0127.try_join_v3(n, p_code);
  b := t0127.try_join(n, p_code);
  perform t0127.expect(a is not distinct from b and b is not distinct from p_expected, p_id,
    p_what || ' [v3: ' || coalesce(a, 'null') || '; v3.1: ' || coalesce(b, 'null') || ']',
    'v3: ' || coalesce(a, 'null') || '; v3.1: ' || coalesce(b, 'null') || '; expected: ' || p_expected);
end
$$;

-- the returned row of a success, v3 against v3.1 (same membership row, so the same text)
create function t0127.row_same_as_v3(n int, p_code text) returns boolean language plpgsql
as $$
declare a text; b text;
begin
  perform t0127.as_user(n);
  a := (t0127.join_v3(p_code, null, 'Synthetic ' || n))::text;
  b := (public.join_trip_via_code(p_code, null, 'Synthetic ' || n))::text;
  return a is not distinct from b and a is not null;
end
$$;

-- EXPLAIN of a prepared statement under a forced plan type; returns the plan text. p_mode: force_generic_plan or force_custom_plan.
-- enable_seqscan is off for the call so that the index choice shows on these tiny tables (settings are local to the calling statement).
create function t0127.explain_prepared(p_prepare text, p_execute text, p_mode text) returns text language plpgsql
as $$
declare r record; res text := '';
begin
  execute 'deallocate all';
  perform set_config('plan_cache_mode', p_mode, true);
  perform set_config('enable_seqscan', 'off', true);
  execute p_prepare;
  for r in execute 'explain (verbose, costs off) ' || p_execute loop
    res := res || r."QUERY PLAN" || E'\n';
  end loop;
  execute 'deallocate all';
  return res;
end
$$;

-- tables for the concurrency tests that apply_all.sh runs with two background psql sessions
create table t0127.barrier (x int);
create table t0127.race_log (tag text, worker text, n int, status text, at timestamptz not null default clock_timestamp());

create function t0127.is_member(n int, trip int) returns boolean language sql volatile
as $$ select exists (select 1 from public.trip_members where trip_id = t0127.tid(trip) and user_id = t0127.uid(n)) $$;
create function t0127.failed(n int) returns int language sql volatile
as $$ select failed_attempts from public.invite_code_attempts where user_id = t0127.uid(n) $$;

grant usage on schema t0127 to public;
grant execute on all functions in schema t0127 to public;
grant all on all tables in schema t0127 to public;

-- ---------------------------------------------------------------------------------------------------------------------
-- Synthetic seed: 60 users, 6 trips with known codes, one owner each:
--   trip 1 AB234 (user 1), trip 2 CD567 (user 2), trip 3 EF789 (user 30), trip 4 GH456 (user 50), trip 5 JK678 (user 51), trip 6 MN234 (user 52).
-- Users 41-45 are the new v3 tests (rotation, clear, no-rotation, window rollover); 54-56 are used by apply_all.sh's concurrency tests.
-- ---------------------------------------------------------------------------------------------------------------------
delete from public.trips where id in (select t0127.tid(g) from generate_series(1, 6) g);
delete from auth.users where id in (select t0127.uid(g) from generate_series(1, 60) g);
insert into auth.users (id, email)
  select t0127.uid(g), 'synthetic-user-' || g || '@example.invalid' from generate_series(1, 60) g;
insert into public.trips (id, name, created_by, invite_code) values
  (t0127.tid(1), 'Synthetic trip one', t0127.uid(1), 'AB234'),
  (t0127.tid(2), 'Synthetic trip two', t0127.uid(2), 'CD567'),
  (t0127.tid(3), 'Synthetic trip three', t0127.uid(30), 'EF789'),
  (t0127.tid(4), 'Synthetic trip four', t0127.uid(50), 'GH456'),
  (t0127.tid(5), 'Synthetic trip five', t0127.uid(51), 'JK678'),
  (t0127.tid(6), 'Synthetic trip six', t0127.uid(52), 'MN234');
insert into public.trip_members (trip_id, user_id, display_name, role) values
  (t0127.tid(1), t0127.uid(1), 'Synthetic Owner One', 'owner'),
  (t0127.tid(2), t0127.uid(2), 'Synthetic Owner Two', 'owner'),
  (t0127.tid(3), t0127.uid(30), 'Synthetic Owner Three', 'owner'),
  (t0127.tid(4), t0127.uid(50), 'Synthetic Owner Four', 'owner'),
  (t0127.tid(5), t0127.uid(51), 'Synthetic Owner Five', 'owner'),
  (t0127.tid(6), t0127.uid(52), 'Synthetic Owner Six', 'owner');

-- A1/A2: what 0127 v3 changed, against the fingerprint taken before it was applied (skipped with a notice if there is none).
select t0127.fp_expect('function', 'join_trip_via_code, record_invite_code_attempt, resolve_invite_code', 'A1',
  '0127 v3 changed EXACTLY three of the functions in schema public (join_trip_via_code, record_invite_code_attempt, resolve_invite_code): body, settings, ACL or owner of every other one, rotate_invite_code, mint, clear, generate_invite_code, join_trip_member_internal and the gate included, is identical to before');
select t0127.fp_expect('column', 'column invite_code_attempts.resolved_at, column invite_code_attempts.resolved_code, column invite_code_attempts.resolved_trip_id', 'A2a',
  'the only column differences on invite_code_attempts are the three new columns (the four existing columns are unchanged, ACLs included)');
select t0127.fp_expect('table', '', 'A2b', 'RLS flags, table ACL and owner of invite_code_attempts are identical to before 0127');
select t0127.fp_expect('policy', '', 'A2c', 'no policy was added to invite_code_attempts (policies compared in full: name, permissive, roles, command, expressions)');
select t0127.focus_expect('pre_focus',
  'column invite_code_attempts.resolved_at attacl, column invite_code_attempts.resolved_code attacl, column invite_code_attempts.resolved_trip_id attacl, '
  || 'function public.join_trip_via_code(text, uuid, text) md5(prosrc), function public.join_trip_via_code(text, uuid, text) proconfig, '
  || 'function public.record_invite_code_attempt(boolean) md5(prosrc), function public.record_invite_code_attempt(boolean) proconfig, '
  || 'function public.resolve_invite_code(text) md5(prosrc), function public.resolve_invite_code(text) proconfig',
  'A3', 'property by property, against the focus fingerprint taken before 0127: the ONLY differences are the body hash and the search_path setting of the three replaced functions, and the three new columns (which carry no ACL, G0g); relrowsecurity, relforcerowsecurity, relacl, owner and policies of invite_code_attempts, and proacl, owner, prosecdef, volatility, result type and argument list of all five functions, and EVERYTHING about the gate and join_trip_member_internal, are identical');

-- ---------------------------------------------------------------------------------------------------------------------
-- Tests 1-5 of the v1 README
-- ---------------------------------------------------------------------------------------------------------------------
-- T1 normal flow: A resolves (page render), then joins (form submit)
select t0127.expect_eq(t0127.status(11, 'AB234'), 'found', 'T1a', 'A resolves a valid code (the join page render)');
select t0127.expect_eq(t0127.try_join(11, 'AB234'), 'OK', 'T1b', 'A then joins by code (the form submit): normal flow works');
select t0127.expect(t0127.is_member(11, 1), 'T1c', 'A is now a member of trip one');
select t0127.expect((select resolved_trip_id = t0127.tid(1) and resolved_code = 'AB234' and resolved_at > now() - interval '5 minutes'
                     from public.invite_code_attempts where user_id = t0127.uid(11)),
  'T1d', 'the resolve stored the trip, the code and the time on A''s own row');

-- T2 B never resolved: a DIRECT join with the RIGHT code must fail with the wrong-code text
select t0127.expect_eq(t0127.try_join(12, 'AB234'), 'invalid invite code | P0001', 'T2a',
  'B (fresh account, never resolved) calling join_trip_via_code directly with the RIGHT code is refused with the wrong-code text');
select t0127.expect(not t0127.is_member(12, 1), 'T2b', 'B is not a member after the refused direct join');

-- T3 B resolves, then joins
select t0127.expect_eq(t0127.status(12, 'AB234'), 'found', 'T3a', 'B opens the join page (resolve)');
select t0127.expect_eq(t0127.try_join(12, 'AB234'), 'OK', 'T3b', 'B then joins');
select t0127.expect(t0127.is_member(12, 1), 'T3c', 'B is now a member');

-- T4 wrong code by direct join: same text as the right-code-without-resolve case (no oracle)
select t0127.expect_eq(t0127.try_join(13, 'ZZ999'), 'invalid invite code | P0001', 'T4a',
  'C: a WRONG code by direct join gives the unchanged error text and SQLSTATE');
select t0127.expect_eq(t0127.try_join(13, 'AB234'), t0127.try_join(13, 'ZZ998'), 'T4b',
  'C: a right code without a resolve and a wrong code give byte-identical error text (message and SQLSTATE)');
select t0127.expect_eq(t0127.status(13, 'ZZ997'), 'not_found', 'T4c', 'C: resolve with a wrong code still returns status not_found');

-- T5 24-hour expiry
select t0127.expect_eq(t0127.status(14, 'AB234'), 'found', 'T5a', 'D resolves');
update public.invite_code_attempts set resolved_at = now() - interval '25 hours' where user_id = t0127.uid(14);
select t0127.expect_eq(t0127.try_join(14, 'AB234'), 'invalid invite code | P0001', 'T5b', 'D joins 25 hours after the resolve: refused, same error text');
select t0127.expect(not t0127.is_member(14, 1), 'T5c', 'D is not a member after the expired attempt');
select t0127.expect_eq(t0127.status(14, 'AB234'), 'found', 'T5d', 'D reloads the page (resolves again)');
select t0127.expect_eq(t0127.try_join(14, 'AB234'), 'OK', 'T5e', 'D can join after the reload');
select t0127.expect_eq(t0127.status(15, 'AB234'), 'found', 'T5f', 'E resolves');
update public.invite_code_attempts set resolved_at = now() - interval '23 hours' where user_id = t0127.uid(15);
select t0127.expect_eq(t0127.try_join(15, 'AB234'), 'OK', 'T5g', 'E joins 23 hours after the resolve: still inside the 24-hour window, allowed');

-- ---------------------------------------------------------------------------------------------------------------------
-- T6 the reset exploit (review finding 1): 9 wrong guesses, resolve own code, 9 more wrong guesses must NOT go past the budget
-- ---------------------------------------------------------------------------------------------------------------------
do $$
declare
  i int; s text; n_nf int := 0; n_th int := 0;
begin
  for i in 1..9 loop
    s := t0127.status(30, 'ZZ' || lpad(i::text, 3, '0'));
    if s is distinct from 'not_found' then raise exception 'FAIL  T6a  wrong guess % returned %', i, s; end if;
  end loop;
  perform t0127.expect_eq(t0127.failed(30)::text, '9', 'T6a', 'X: nine wrong guesses were counted (failed_attempts = 9)');
  perform t0127.expect_eq(t0127.status(30, 'EF789'), 'found', 'T6b', 'X resolves its OWN valid code (any free account can have one)');
  perform t0127.expect_eq(t0127.failed(30)::text, '9', 'T6c',
    'THE FIX: that success did NOT reset failed_attempts (still 9; in 0074 it went back to 0)');
  for i in 10..18 loop
    s := t0127.status(30, 'ZZ' || lpad(i::text, 3, '0'));
    if s = 'not_found' then n_nf := n_nf + 1;
    elsif s = 'throttled' then n_th := n_th + 1;
    else raise exception 'FAIL  T6d  unexpected status % for guess %', s, i; end if;
  end loop;
  perform t0127.expect_eq(n_nf::text, '1', 'T6d', 'X: of nine more wrong guesses exactly ONE was checked (the 10th of the budget)');
  perform t0127.expect_eq(n_th::text, '8', 'T6e', 'X: the other eight were throttled');
  perform t0127.expect_eq(t0127.failed(30)::text, '10', 'T6f', 'X: failed_attempts stopped at 10, the budget was not refilled');
  perform t0127.expect_eq(t0127.status(30, 'EF789'), 'throttled', 'T6g', 'X: while over budget even the correct code returns throttled (existing behaviour kept)');
end
$$;
-- X holds one valid code and has resolved it; that must not let X join a DIFFERENT trip by direct join with a guessed (here: right) code
select t0127.expect_eq(t0127.try_join(30, 'AB234'), 'invalid invite code | P0001', 'T6h',
  'X (resolved only its own code) cannot join trip one by a direct join with its (right) code');
select t0127.expect(not t0127.is_member(30, 1), 'T6i', 'X is not a member of trip one');

-- T7 the existing time-window reset still works (and is the only reset)
update public.invite_code_attempts set window_started_at = now() - interval '16 minutes' where user_id = t0127.uid(30);
select t0127.expect_eq(t0127.status(30, 'ZZ999'), 'not_found', 'T7a', 'X: 16 minutes later the existing window reset gives the budget back');
select t0127.expect_eq(t0127.failed(30)::text, '1', 'T7b', 'X: failed_attempts = 1 (reset by the window, then one new failure)');
select t0127.expect((select lifetime_failures from public.invite_code_attempts where user_id = t0127.uid(30)) = 11,
  'T7c', 'X: lifetime_failures kept counting (9 + 1 + 1 = 11)');
update public.invite_code_attempts
  set lifetime_failures = 50, failed_attempts = 10, window_started_at = now() - interval '16 minutes' where user_id = t0127.uid(30);
select t0127.expect_eq(t0127.status(30, 'ZZ998'), 'throttled', 'T7d', 'X: at 50 lifetime failures the window is 1 hour: 16 minutes is still throttled');
update public.invite_code_attempts set window_started_at = now() - interval '61 minutes' where user_id = t0127.uid(30);
select t0127.expect_eq(t0127.status(30, 'ZZ997'), 'not_found', 'T7e', 'X: after 61 minutes the budget is back (existing behaviour kept)');

-- T8 documented limit: one remembered trip per account (the last one resolved)
select t0127.expect_eq(t0127.status(16, 'AB234'), 'found', 'T8a', 'F opens the join page for trip one');
select t0127.expect_eq(t0127.status(16, 'CD567'), 'found', 'T8b', 'F opens the join page for trip two in another tab');
select t0127.expect_eq(t0127.try_join(16, 'AB234'), 'invalid invite code | P0001', 'T8c',
  'DOCUMENTED LIMIT: F submits trip one''s form after trip two resolved: refused, must reload');
select t0127.expect_eq(t0127.try_join(16, 'CD567'), 'OK', 'T8d', 'F can join the last resolved trip (trip two)');
-- T8e-h the app's recovery for that limit (joinByCodeWithRecovery, src/lib/join-by-code.ts): on 'invalid invite code' it resolves the
-- same code again, server-side and through the throttle, then retries the join once. Two valid invites open at once must both end up
-- joined this way, and the re-resolve must cost nothing against the failure budget.
select t0127.expect_eq(t0127.status(16, 'AB234'), 'found', 'T8e', 'recovery: the app re-resolves trip one''s code after the refused submit');
select t0127.expect_eq(t0127.failed(16)::text, '0', 'T8f', 'F''s three successful resolves cost nothing (failed_attempts still 0)');
select t0127.expect_eq(t0127.try_join(16, 'AB234'), 'OK', 'T8g', 'the retried join of trip one succeeds');
select t0127.expect(t0127.is_member(16, 1) and t0127.is_member(16, 2), 'T8h', 'F is a member of BOTH trips: two invites open at once both joined');

-- T9 not signed in: unchanged message
select t0127.as_user(null);
select t0127.expect_eq(t0127.err($q$select public.resolve_invite_code('AB234')$q$), 'not authenticated | P0001', 'T9a', 'resolve without a user: unchanged error text');
select t0127.expect_eq(t0127.err($q$select public.join_trip_via_code('AB234')$q$), 'not authenticated | P0001', 'T9b', 'join without a user: unchanged error text');

-- T10 unchanged shapes and normalisation
select t0127.as_user(17);
select t0127.expect_eq((select string_agg(k, ',' order by k) from json_object_keys(public.resolve_invite_code('ab-234')) k),
  'already_member,name,preview,status,trip_id', 'T10a', 'resolve for a non-member returns the same keys as before (code typed lower case with a dash)');
select t0127.expect_eq((select resolved_code from public.invite_code_attempts where user_id = t0127.uid(17)), 'AB234', 'T10a2',
  'the code is stored NORMALISED (typed as ab-234, stored as AB234, the form trips.invite_code has)');
select t0127.expect_eq(t0127.try_join(17, ' a b - 2 3 4 '), 'OK', 'T10b', 'a code typed with spaces, dash and lower case still joins (normalisation unchanged)');
select t0127.as_user(1);
select t0127.expect((public.resolve_invite_code('AB234')->>'already_member') = 'true' and (public.resolve_invite_code('AB234')->>'preview') is null,
  'T10c', 'resolve for an existing member: already_member true, preview null (unchanged)');
select t0127.as_user(18);
select t0127.expect((select count(*) from json_object_keys(public.resolve_invite_code('ZZ555'))) = 1
  and (public.resolve_invite_code('ZZ554')->>'status') = 'not_found', 'T10d', 'resolve with a wrong code returns exactly {status: not_found} (unchanged)');
select t0127.expect_eq(t0127.try_join(19, null), 'invalid invite code | P0001', 'T10e', 'join with a NULL code: unchanged error text');
select t0127.expect_eq(t0127.try_join(19, ''), 'invalid invite code | P0001', 'T10f', 'join with an empty code: unchanged error text');
select t0127.expect_eq(t0127.status(19, 'AB234'), 'found', 'T10g', 'the same user then resolves a valid code');
select t0127.expect_eq(t0127.try_join(19, ''), 'invalid invite code | P0001', 'T10h', 'join with an empty code after a resolve: still refused');
select t0127.expect_eq(t0127.try_join(19, 'AB234'), 'OK', 'T10i', 'and joins with the right code');

-- T11 structure: the guessed code is never used to search; helper has no reset; function settings
select t0127.expect((select regexp_replace(prosrc, '--[^\n]*', '', 'g') !~* 'select[^;]*\mv_code\M'
                            and regexp_replace(prosrc, '--[^\n]*', '', 'g') !~* 'invite_code\s*=\s*v_code'
                            and (select count(*) from regexp_matches(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\mv_code\M', 'g')) = 2  -- its declaration and the one PL/pgSQL comparison
                            and (select count(*) from regexp_matches(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\mp_code\M', 'g')) = 1  -- only in that declaration
                            and regexp_replace(prosrc, '--[^\n]*', '', 'g') ~* 'v_rc\s+is\s+distinct\s+from\s+v_code'
                     from pg_proc where oid = 'public.join_trip_via_code(text, uuid, text)'::regprocedure),
  'T11a', 'join_trip_via_code (comments stripped): the sent code v_code is in NO select statement and never meets trips.invite_code; it occurs exactly twice (its declaration and one PL/pgSQL comparison with the stored v_rc); the raw argument p_code occurs once (that declaration)');
select t0127.expect((select regexp_replace(prosrc, '--[^\n]*', '', 'g') ~* 'select\s+a\.resolved_trip_id,\s*a\.resolved_code\s+into\s+v_rt,\s*v_rc\s+from\s+invite_code_attempts\s+a\s+where\s+a\.user_id\s*=\s*auth\.uid\(\)\s+and\s+a\.resolved_at\s*>\s*now\(\)\s*-\s*interval\s*''24 hours'';'
                     from pg_proc where oid = 'public.join_trip_via_code(text, uuid, text)'::regprocedure),
  'T11e', 'step 1 is exactly: select a.resolved_trip_id, a.resolved_code into v_rt, v_rc from invite_code_attempts a where a.user_id = auth.uid() and a.resolved_at > now() - interval ''24 hours'' (keyed by the caller''s user id only)');
select t0127.expect((select regexp_replace(prosrc, '--[^\n]*', '', 'g') ~* 'select\s+t\.id\s+into\s+v_trip_id\s+from\s+trips\s+t\s+where\s+t\.id\s*=\s*v_rt\s+and\s+t\.invite_code\s*=\s*v_rc;'
                            -- FROM words minus the "IS DISTINCT FROM" operator of the PL/pgSQL comparison (step 2): that one is not a statement (fix of 13 Nov 2026 after the first real run: the plain count saw 3)
                            and ((select count(*) from regexp_matches(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\mfrom\M', 'gi'))
                                 - (select count(*) from regexp_matches(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\mdistinct\s+from\M', 'gi'))) = 2
                     from pg_proc where oid = 'public.join_trip_via_code(text, uuid, text)'::regprocedure),
  'T11f', 'step 3 is exactly: select t.id into v_trip_id from trips t where t.id = v_rt and t.invite_code = v_rc (stored values only); these are the only two statements with a FROM in the function (the IS DISTINCT FROM operator is not counted)');
select t0127.expect((select (select count(*) from regexp_matches(regexp_replace(prosrc, '--[^\n]*', '', 'g'), 'raise exception ''invalid invite code''', 'g')) = 2
                            and regexp_replace(prosrc, '--[^\n]*', '', 'g') ~* 'if\s+v_rc\s+is\s+null\s+or\s+v_rt\s+is\s+null\s+or\s+v_rc\s+is\s+distinct\s+from\s+v_code\s+then\s+raise\s+exception\s+''invalid invite code'';\s+end\s+if;'
                     from pg_proc where oid = 'public.join_trip_via_code(text, uuid, text)'::regprocedure),
  'T11g', 'the early exit is a PL/pgSQL IF (no SQL), and both refusals raise the same text: ''invalid invite code''');
select t0127.expect((select pg_get_function_result(oid) = 'trip_members' and pronargs = 3 and pronargdefaults = 2
                     from pg_proc where oid = 'public.join_trip_via_code(text, uuid, text)'::regprocedure),
  'T11h', 'join_trip_via_code keeps its return type (trip_members), three arguments, two with defaults (A3 compares the full argument list and result with the pre-0127 fingerprint)');
select t0127.expect((select prosrc !~* 'failed_attempts\s*=\s*0' from pg_proc where oid = 'public.record_invite_code_attempt(boolean)'::regprocedure),
  'T11b', 'record_invite_code_attempt no longer contains a failed_attempts = 0 reset');
select t0127.expect((select bool_and(prosecdef and exists (select 1 from unnest(proconfig) c where c ~ '^search_path=public,\s*pg_temp$'))
                     from pg_proc where oid in ('public.record_invite_code_attempt(boolean)'::regprocedure,
                                                'public.resolve_invite_code(text)'::regprocedure,
                                                'public.join_trip_via_code(text, uuid, text)'::regprocedure)),
  'T11c', 'the three replaced functions are security definer with search_path = public, pg_temp');
select t0127.expect((select bool_and(pg_get_userbyid(p.proowner) = pg_get_userbyid(c.relowner))
                     from pg_proc p, pg_class c
                     where c.oid = 'public.invite_code_attempts'::regclass
                       and p.oid in ('public.record_invite_code_attempt(boolean)'::regprocedure,
                                     'public.resolve_invite_code(text)'::regprocedure,
                                     'public.invite_code_attempt_gate()'::regprocedure)),
  'T11d', 'the security definer functions are owned by the table owner (so they can write the table although every API role is revoked)');

-- ---------------------------------------------------------------------------------------------------------------------
-- T12 THE v2 GAP (Second Opinion, 13 Nov): resolve -> the host rotates the code -> repeated direct joins, the NEW code included
-- ---------------------------------------------------------------------------------------------------------------------
select t0127.expect_eq(t0127.status(41, 'GH456'), 'found', 'T12a', 'G resolves trip four (code GH456) through the throttled resolve');
select t0127.expect((select resolved_trip_id = t0127.tid(4) and resolved_code = 'GH456' and resolved_at > now() - interval '5 minutes'
                     from public.invite_code_attempts where user_id = t0127.uid(41)),
  'T12b', 'the resolve stored trip four, the code GH456 and the time on G''s row');
insert into t0127.kv values ('code4', t0127.rotate(50, 4));
select t0127.expect((select v <> 'GH456' and v ~ '^[A-Z]{2}[2-9]{3}$' from t0127.kv where k = 'code4'),
  'T12c', 'the host (owner of trip four) rotated the code with the real rotate_invite_code: the new code differs and has the usual shape');
select t0127.expect((select invite_code = (select v from t0127.kv where k = 'code4') from public.trips where id = t0127.tid(4)),
  'T12d', 'trip four now has the new code');
do $$
declare
  i int; res text[] := '{}'; newcode text := (select v from t0127.kv where k = 'code4');
begin
  for i in 1..30 loop
    res := res || t0127.try_join(41, 'GH456');                              -- the OLD code, which G did resolve
    res := res || t0127.try_join(41, newcode);                              -- the NEW code: the case Second Opinion described
    res := res || t0127.try_join(41, lower(newcode));                       -- the new code, typed differently
    res := res || t0127.try_join(41, 'ZZ' || lpad(i::text, 3, '0'));        -- a wrong code
  end loop;
  perform t0127.expect_eq(array_length(res, 1)::text, '120', 'T12e', '120 direct joins were made (30 each: old code, new code, new code in lower case, wrong code)');
  perform t0127.expect_eq((select count(distinct x) from unnest(res) x)::text, '1', 'T12f',
    'all 120 gave ONE and the same result text and SQLSTATE: the new code, sent 60 times, is indistinguishable from a wrong code');
  perform t0127.expect_eq(res[1], 'invalid invite code | P0001', 'T12g', 'and that result is the ordinary wrong-code text');
end
$$;
select t0127.expect(not t0127.is_member(41, 4), 'T12h', 'G is NOT a member of trip four after all of that');
select t0127.expect_eq(t0127.failed(41)::text, '0', 'T12i', 'the joins charged nothing (failed_attempts still 0): by design, and harmless now');
select t0127.expect((select resolved_trip_id = t0127.tid(4) and resolved_code = 'GH456' from public.invite_code_attempts where user_id = t0127.uid(41)),
  'T12j', 'the failed joins did not change the remembered resolve');
-- another trip takes over the old string: the remembered TRIP must match too
update public.trips set invite_code = 'GH456' where id = t0127.tid(5);
select t0127.expect_eq(t0127.try_join(41, 'GH456'), 'invalid invite code | P0001', 'T12k',
  'trip five now holds the string GH456 (set directly, as the database owner); G resolved GH456 for trip FOUR and cannot use it to join trip five');
select t0127.expect(not t0127.is_member(41, 5), 'T12l', 'G is not a member of trip five');
update public.trips set invite_code = 'JK678' where id = t0127.tid(5);
-- the old code is dead for resolving too, and trying it is CHARGED; the new code must go through the throttle
select t0127.expect_eq(t0127.status(41, 'GH456'), 'not_found', 'T12m', 'the old code now resolves as not_found (a charged attempt)');
select t0127.expect_eq(t0127.failed(41)::text, '1', 'T12n', 'and failed_attempts is 1');
select t0127.expect_eq(t0127.status(41, (select v from t0127.kv where k = 'code4')), 'found', 'T12o', 'G resolves the NEW code, through the throttle');
select t0127.expect_eq(t0127.try_join(41, (select v from t0127.kv where k = 'code4')), 'OK', 'T12p', 'and then joins with it');
select t0127.expect(t0127.is_member(41, 4), 'T12q', 'G is now a member of trip four, by the ordinary path');
-- clear, then mint: also a change of code
select t0127.expect_eq(t0127.status(42, 'MN234'), 'found', 'T12r', 'H resolves trip six (code MN234)');
select t0127.as_user(52);
select public.clear_invite_code(t0127.tid(6));
select t0127.expect_eq(t0127.try_join(42, 'MN234'), 'invalid invite code | P0001', 'T12s', 'the owner CLEARS the code: H joining with the old code is refused (the trip has no code)');
select t0127.as_user(52);
insert into t0127.kv values ('code6', (public.mint_invite_code(t0127.tid(6)))->>'invite_code');
select t0127.expect_eq(t0127.try_join(42, (select v from t0127.kv where k = 'code6')), 'invalid invite code | P0001', 'T12t',
  'the owner mints a new code: H, who never resolved it, cannot join with it (1 in about 271,000 the mint redraws MN234; then rerun)');
select t0127.expect_eq(t0127.try_join(42, 'MN234'), 'invalid invite code | P0001', 'T12u', 'and the old code still fails');
-- documented edge: the binding is to the code string
update public.trips set invite_code = 'MN234' where id = t0127.tid(6);
select t0127.expect_eq(t0127.try_join(42, 'MN234'), 'OK', 'T12v',
  'DOCUMENTED EDGE: if trip six''s code is set back to exactly the string H resolved, inside 24 hours, the remembered resolve works again (it is the same code)');

-- ---------------------------------------------------------------------------------------------------------------------
-- T13 resolve -> join within 24 hours still works when the code was NOT rotated
-- ---------------------------------------------------------------------------------------------------------------------
select t0127.expect_eq(t0127.status(43, 'CD567'), 'found', 'T13a', 'J resolves trip two');
select t0127.as_user(2);
select t0127.expect_eq((public.mint_invite_code(t0127.tid(2)))->>'invite_code', 'CD567', 'T13b',
  'the owner opens the invite box again: mint_invite_code returns the SAME code (idempotent): nothing was rotated');
select t0127.expect(public.rotate_share_token(t0127.tid(2)) is not null, 'T13c', 'the owner resets the invite LINK (another capability): the code is untouched');
select t0127.expect((select invite_code = 'CD567' from public.trips where id = t0127.tid(2)), 'T13d', 'trip two still has the code CD567');
update public.invite_code_attempts set resolved_at = now() - interval '23 hours' where user_id = t0127.uid(43);
select t0127.expect_eq(t0127.try_join(43, ' c d - 5 6 7 '), 'OK', 'T13e', 'J joins 23 hours after the resolve, code typed with spaces, dash and lower case: works');
select t0127.expect_eq(t0127.try_join(43, 'CD567'), 'OK', 'T13f', 'a second submit (double click) is the same idempotent success: the remembered resolve is not used up by joining');
select t0127.expect((select resolved_code = 'CD567' and resolved_trip_id = t0127.tid(2) from public.invite_code_attempts where user_id = t0127.uid(43)),
  'T13g', 'the remembered resolve is unchanged by the joins');

-- ---------------------------------------------------------------------------------------------------------------------
-- T14 nine failures, a success, the tenth failure, and the window rollover by hand (16 minutes)
-- ---------------------------------------------------------------------------------------------------------------------
do $$
declare
  i int; s text;
begin
  for i in 1..9 loop
    s := t0127.status(44, 'ZY' || lpad(i::text, 3, '0'));
    if s is distinct from 'not_found' then raise exception 'FAIL  T14a  wrong guess % returned %', i, s; end if;
  end loop;
  perform t0127.expect_eq(t0127.failed(44)::text, '9', 'T14a', 'K: nine wrong guesses were counted');
  perform t0127.expect_eq(t0127.status(44, 'CD567'), 'found', 'T14b', 'K resolves a valid code with nine failures on the books');
  perform t0127.expect_eq(t0127.failed(44)::text, '9', 'T14c', 'still 9: the success reset nothing');
  perform t0127.expect_eq(t0127.status(44, 'ZY010'), 'not_found', 'T14d', 'the tenth failure is still checked');
  perform t0127.expect_eq(t0127.status(44, 'ZY011'), 'throttled', 'T14e', 'the eleventh call is throttled');
end
$$;
update public.invite_code_attempts set window_started_at = now() - interval '14 minutes' where user_id = t0127.uid(44);
select t0127.expect_eq(t0127.status(44, 'ZY012'), 'throttled', 'T14f', '14 minutes after the window began: still throttled (window is 15 minutes)');
update public.invite_code_attempts set window_started_at = now() - interval '16 minutes' where user_id = t0127.uid(44);
select t0127.expect_eq(t0127.status(44, 'ZY013'), 'not_found', 'T14g', '16 minutes: the existing window reset gave the budget back (this call was checked)');
select t0127.expect_eq(t0127.failed(44)::text, '1', 'T14h', 'failed_attempts = 1: reset to 0 by the window, then this one failure');
select t0127.expect((select window_started_at > now() - interval '1 minute' from public.invite_code_attempts where user_id = t0127.uid(44)), 'T14i',
  'the window start moved to now');
select t0127.expect((select resolved_code = 'CD567' and resolved_trip_id = t0127.tid(2) and resolved_at > now() - interval '1 hour'
                     from public.invite_code_attempts where user_id = t0127.uid(44)),
  'T14j', 'the window reset left the remembered resolve alone (trip, code, time)');
select t0127.expect((select lifetime_failures from public.invite_code_attempts where user_id = t0127.uid(44)) = 11, 'T14k',
  'lifetime_failures kept counting: 9 + 1 + 1 = 11');
select t0127.expect_eq(t0127.try_join(44, 'CD567'), 'OK', 'T14l', 'a join with the remembered code works after the rollover (joins are not gated)');

-- ---------------------------------------------------------------------------------------------------------------------
-- T15 DOCUMENTED LIMIT (accepted): same-trip string restoration within 24 hours. resolve -> rotate -> the identical string forced back by
-- hand (the fixture does what a second change by the host would do by chance, about 1 in 271,000) -> the old remembered resolve works again.
-- ---------------------------------------------------------------------------------------------------------------------
select t0127.expect_eq(t0127.status(46, 'EF789'), 'found', 'T15a', 'user 46 resolves trip three (code EF789)');
select t0127.expect_eq(t0127.status(47, 'EF789'), 'found', 'T15b', 'user 47 resolves trip three as well');
update public.invite_code_attempts set resolved_at = now() - interval '25 hours' where user_id = t0127.uid(47);
insert into t0127.kv values ('code3', t0127.rotate(30, 3));
select t0127.expect((select v <> 'EF789' and v ~ '^[A-Z]{2}[2-9]{3}$' from t0127.kv where k = 'code3'), 'T15c',
  'the owner of trip three rotates the code with the real rotate_invite_code: a different string of the usual shape');
select t0127.d(46, 'EF789', 'invalid invite code | P0001', 'T15d', 'after the rotation: user 46 with the old code is refused');
select t0127.d(46, (select v from t0127.kv where k = 'code3'), 'invalid invite code | P0001', 'T15e', 'and with the new code');
update public.trips set invite_code = 'EF789' where id = t0127.tid(3);
select t0127.d(46, 'EF789', 'OK', 'T15f',
  'DOCUMENTED LIMIT: the trip''s code is forced back to the identical string EF789 inside 24 hours: user 46''s remembered resolve works again (same string, same trip)');
select t0127.expect(t0127.is_member(46, 3), 'T15g', 'user 46 is a member of trip three: the limit is real, not hypothetical (and it is bounded as T15h shows)');
select t0127.d(47, 'EF789', 'invalid invite code | P0001', 'T15h', 'the 24-hour bound still holds: user 47''s resolve was 25 hours old, so the restored string does not help it');
select t0127.expect((select v <> 'EF789' from t0127.kv where k = 'code3') and (select invite_code = 'EF789' from public.trips where id = t0127.tid(3)),
  'T15i', 'trip three ends with its original code EF789 again (fixture restored)');

-- ---------------------------------------------------------------------------------------------------------------------
-- D1-D10 differential: v3's join body (t0127.join_v3, verbatim) against v3.1's real function, same account and code, case by case.
-- Every case must give the same result text and SQLSTATE in both, and the expected one.
-- ---------------------------------------------------------------------------------------------------------------------
delete from public.trips where id in (select t0127.tid(g) from generate_series(7, 10) g);
insert into public.trips (id, name, created_by, invite_code) values
  (t0127.tid(7), 'Synthetic trip seven', t0127.uid(57), 'MX234'),
  (t0127.tid(8), 'Synthetic trip eight', t0127.uid(58), 'MY234'),
  (t0127.tid(9), 'Synthetic trip nine', t0127.uid(59), 'MZ234'),
  (t0127.tid(10), 'Synthetic trip ten', t0127.uid(60), 'MW234');
insert into public.trip_members (trip_id, user_id, display_name, role) values
  (t0127.tid(7), t0127.uid(57), 'Synthetic Owner Seven', 'owner'),
  (t0127.tid(8), t0127.uid(58), 'Synthetic Owner Eight', 'owner'),
  (t0127.tid(9), t0127.uid(59), 'Synthetic Owner Nine', 'owner'),
  (t0127.tid(10), t0127.uid(60), 'Synthetic Owner Ten', 'owner');
-- D1 no row at all
select t0127.expect(not exists (select 1 from public.invite_code_attempts where user_id = t0127.uid(31)), 'D1a', 'user 31 has no row in invite_code_attempts');
select t0127.d(31, 'AB234', 'invalid invite code | P0001', 'D1b', 'D1 no row: the right code');
-- D2 a row (failures) but never a resolve
select t0127.expect_eq(t0127.status(32, 'ZZ111'), 'not_found', 'D2a', 'user 32 makes one wrong resolve: a row exists, nothing remembered');
select t0127.d(32, 'AB234', 'invalid invite code | P0001', 'D2b', 'D2 a row but no resolve: the right code');
-- D3 stale (25 hours)
select t0127.expect_eq(t0127.status(33, 'AB234'), 'found', 'D3a', 'user 33 resolves trip one');
update public.invite_code_attempts set resolved_at = now() - interval '25 hours' where user_id = t0127.uid(33);
select t0127.d(33, 'AB234', 'invalid invite code | P0001', 'D3b', 'D3 stale resolve (25 hours)');
-- D4 a different code: another valid code, and a wrong one
select t0127.expect_eq(t0127.status(34, 'AB234'), 'found', 'D4a', 'user 34 resolves trip one');
select t0127.d(34, 'CD567', 'invalid invite code | P0001', 'D4b', 'D4 another trip''s valid code');
select t0127.d(34, 'ZZ999', 'invalid invite code | P0001', 'D4c', 'D4 a wrong code');
-- D5 rotated: the old code and the new code
select t0127.expect_eq(t0127.status(35, 'MX234'), 'found', 'D5a', 'user 35 resolves trip seven (MX234)');
insert into t0127.kv values ('code7', t0127.rotate(57, 7));
select t0127.d(35, 'MX234', 'invalid invite code | P0001', 'D5b', 'D5 rotated: the old code');
select t0127.d(35, (select v from t0127.kv where k = 'code7'), 'invalid invite code | P0001', 'D5c', 'D5 rotated: the new code');
-- D6 cleared
select t0127.expect_eq(t0127.status(36, 'MY234'), 'found', 'D6a', 'user 36 resolves trip eight (MY234)');
select t0127.as_user(58);
select public.clear_invite_code(t0127.tid(8));
select t0127.d(36, 'MY234', 'invalid invite code | P0001', 'D6b', 'D6 cleared: the old code');
-- D7 deleted trip
select t0127.expect_eq(t0127.status(37, 'MZ234'), 'found', 'D7a', 'user 37 resolves trip nine (MZ234)');
delete from public.trips where id = t0127.tid(9);
select t0127.d(37, 'MZ234', 'invalid invite code | P0001', 'D7b', 'D7 deleted trip (the remembered id dangles)');
-- D8 defensive branches: a remembered row with a null id, a null code or a null time (the resolve never writes these; a manual edit could)
select t0127.expect_eq(t0127.status(38, 'AB234'), 'found', 'D8a', 'user 38 resolves trip one');
update public.invite_code_attempts set resolved_trip_id = null where user_id = t0127.uid(38);
select t0127.d(38, 'AB234', 'invalid invite code | P0001', 'D8b', 'D8 resolved_trip_id null');
select t0127.expect_eq(t0127.status(39, 'AB234'), 'found', 'D8c', 'user 39 resolves trip one');
update public.invite_code_attempts set resolved_code = null where user_id = t0127.uid(39);
select t0127.d(39, 'AB234', 'invalid invite code | P0001', 'D8d', 'D8 resolved_code null');
select t0127.expect_eq(t0127.status(40, 'AB234'), 'found', 'D8e', 'user 40 resolves trip one');
update public.invite_code_attempts set resolved_at = null where user_id = t0127.uid(40);
select t0127.d(40, 'AB234', 'invalid invite code | P0001', 'D8f', 'D8 resolved_at null');
-- D9 another trip takes over the old string
select t0127.expect_eq(t0127.status(26, 'MW234'), 'found', 'D9a', 'user 26 resolves trip ten (MW234)');
insert into t0127.kv values ('code10', t0127.rotate(60, 10));
update public.trips set invite_code = 'MW234' where id = t0127.tid(5);
select t0127.d(26, 'MW234', 'invalid invite code | P0001', 'D9b', 'D9 trip five now holds MW234: the remembered trip id (trip ten) does not match');
update public.trips set invite_code = 'JK678' where id = t0127.tid(5);
-- D10 a success typed with spaces, a dash and lower case, and the returned row
select t0127.expect_eq(t0127.status(27, 'ab-234'), 'found', 'D10a', 'user 27 resolves trip one typed as ab-234');
select t0127.d(27, ' a b - 2 3 4 ', 'OK', 'D10b', 'D10 normalisation: typed with spaces, dash and lower case, both join');
select t0127.expect(t0127.row_same_as_v3(27, 'AB234'), 'D10c', 'D10 the returned trip_members row is the same text in v3 and v3.1 (same shape, same membership)');

-- ---------------------------------------------------------------------------------------------------------------------
-- Grants and RLS: trusted state (review finding 2). Catalog checks first.
-- ---------------------------------------------------------------------------------------------------------------------
select t0127.expect((select relrowsecurity from pg_class where oid = 'public.invite_code_attempts'::regclass),
  'G0a', 'row level security is ON for invite_code_attempts');
select t0127.expect((select count(*) from pg_policies where schemaname = 'public' and tablename = 'invite_code_attempts') = 0,
  'G0b', 'there is NO policy on invite_code_attempts (RLS on + no policy = no row access for anyone subject to RLS)');
select t0127.expect((select count(*) from pg_attribute where attrelid = 'public.invite_code_attempts'::regclass and attnum > 0 and not attisdropped) = 7,
  'G0c', 'the table has exactly 7 columns (4 from 0074: user_id, window_started_at, failed_attempts, lifetime_failures + resolved_trip_id + resolved_at + resolved_code)');   -- fixed 14 Nov 2026 after the first real run: 0074 creates FOUR columns, not five
select t0127.expect((select string_agg(attname || ' ' || format_type(atttypid, atttypmod) || ' ' || attnotnull::text, ', ' order by attname)
                     from pg_attribute where attrelid = 'public.invite_code_attempts'::regclass and attname like 'resolved\_%' and not attisdropped)
  = 'resolved_at timestamp with time zone false, resolved_code text false, resolved_trip_id uuid false', 'G0c2',
  'the three new columns are plain nullable: resolved_at timestamptz, resolved_code text, resolved_trip_id uuid, no NOT NULL');
select t0127.expect(not exists (select 1 from pg_attrdef d where d.adrelid = 'public.invite_code_attempts'::regclass
                                and d.adnum in (select attnum from pg_attribute where attrelid = d.adrelid and attname like 'resolved\_%')),
  'G0c3', 'the three new columns have no default');
select t0127.expect(not exists (
    select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
    where has_table_privilege(r, 'public.invite_code_attempts', p)),
  'G0d', 'anon and authenticated hold NO table-level privilege on invite_code_attempts');
select t0127.expect(not exists (
    select 1 from unnest(array['anon', 'authenticated']) r, pg_attribute a, unnest(array['SELECT','INSERT','UPDATE','REFERENCES']) p
    where a.attrelid = 'public.invite_code_attempts'::regclass and a.attnum > 0 and not a.attisdropped
      and has_column_privilege(r, 'public.invite_code_attempts', a.attname, p)),
  'G0e', 'anon and authenticated hold NO column-level privilege on ANY column (counters and all three new columns)');
select t0127.expect(not exists (select 1 from pg_class c, aclexplode(c.relacl) a where c.oid = 'public.invite_code_attempts'::regclass and a.grantee = 0),
  'G0f', 'PUBLIC holds no privilege on the table');
select t0127.expect(not exists (
    select 1 from pg_attribute a, aclexplode(a.attacl) x
    where a.attrelid = 'public.invite_code_attempts'::regclass and a.attname in ('resolved_trip_id', 'resolved_at', 'resolved_code')
      and (x.grantee = 0 or x.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated')))),
  'G0g', 'the three new columns carry no column ACL entry for PUBLIC, anon or authenticated');
-- EXECUTE on the helpers: closed to PUBLIC, anon, authenticated
select t0127.expect(not has_function_privilege('anon', 'public.record_invite_code_attempt(boolean)', 'EXECUTE')
                and not has_function_privilege('authenticated', 'public.record_invite_code_attempt(boolean)', 'EXECUTE'),
  'F1a', 'anon and authenticated cannot EXECUTE record_invite_code_attempt(boolean)');
select t0127.expect((select proacl is not null and not exists (select 1 from aclexplode(proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
                     from pg_proc where oid = 'public.record_invite_code_attempt(boolean)'::regprocedure),
  'F1b', 'PUBLIC cannot EXECUTE record_invite_code_attempt(boolean) (an ACL exists and has no PUBLIC entry)');
select t0127.expect(not has_function_privilege('anon', 'public.invite_code_attempt_gate()', 'EXECUTE')
                and not has_function_privilege('authenticated', 'public.invite_code_attempt_gate()', 'EXECUTE'),
  'F2a', 'anon and authenticated cannot EXECUTE invite_code_attempt_gate()');
select t0127.expect((select proacl is not null and not exists (select 1 from aclexplode(proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
                     from pg_proc where oid = 'public.invite_code_attempt_gate()'::regprocedure),
  'F2b', 'PUBLIC cannot EXECUTE invite_code_attempt_gate()');
-- the two entry points stay callable by signed-in users (existing callers: src/lib/data/trips.ts l.1429 and l.1441)
select t0127.expect(has_function_privilege('authenticated', 'public.resolve_invite_code(text)', 'EXECUTE')
                and has_function_privilege('authenticated', 'public.join_trip_via_code(text, uuid, text)', 'EXECUTE'),
  'F3', 'authenticated CAN execute resolve_invite_code(text) and join_trip_via_code(text, uuid, text) (existing callers keep working)');
do $$
begin
  raise notice 'INFO  F4  anon can execute resolve_invite_code: %, join_trip_via_code: % (not changed by 0127; both raise ''not authenticated'' at once)',
    has_function_privilege('anon', 'public.resolve_invite_code(text)', 'EXECUTE'),
    has_function_privilege('anon', 'public.join_trip_via_code(text, uuid, text)', 'EXECUTE');
  raise notice 'INFO  F5  service_role table privileges on invite_code_attempts: SELECT % INSERT % UPDATE % DELETE % (trusted, server side; not changed)',
    has_table_privilege('service_role', 'public.invite_code_attempts', 'SELECT'), has_table_privilege('service_role', 'public.invite_code_attempts', 'INSERT'),
    has_table_privilege('service_role', 'public.invite_code_attempts', 'UPDATE'), has_table_privilege('service_role', 'public.invite_code_attempts', 'DELETE');
  raise notice 'INFO  F6  force row level security on the table: % (unknown on live; the table owner bypasses RLS when it is off)',
    (select relforcerowsecurity from pg_class where oid = 'public.invite_code_attempts'::regclass);
  raise notice 'INFO  F7  CREATE on schema public: anon %, authenticated %, PUBLIC % (this throwaway only; the live values are UNKNOWN: query in TEST-PLAN.md. The pg_temp-last search_path helps only if no untrusted role can create objects in public)',
    has_schema_privilege('anon', 'public', 'CREATE'), has_schema_privilege('authenticated', 'public', 'CREATE'),
    exists (select 1 from pg_namespace n, aclexplode(n.nspacl) x where n.nspname = 'public' and x.grantee = 0 and x.privilege_type = 'CREATE');
end
$$;

-- Behavioural grant checks: the same statements run AS the API roles must be refused (42501), one check per statement and role.
select t0127.as_user(20);
set role authenticated;
do $$
declare
  stmts text[] := array[
    'update public.invite_code_attempts set failed_attempts = 0',
    'update public.invite_code_attempts set lifetime_failures = 0',
    'update public.invite_code_attempts set window_started_at = now()',
    'update public.invite_code_attempts set resolved_trip_id = null',
    'update public.invite_code_attempts set resolved_at = now()',
    'update public.invite_code_attempts set resolved_code = ''AB234''',
    'update public.invite_code_attempts set resolved_trip_id = ''11111111-0000-4000-8000-000000000001'', resolved_code = ''AB234'', resolved_at = now()',
    'insert into public.invite_code_attempts (user_id, resolved_trip_id, resolved_code, resolved_at) values (''00000000-0000-4000-8000-000000000020'', ''11111111-0000-4000-8000-000000000001'', ''AB234'', now())',
    'delete from public.invite_code_attempts',
    'truncate public.invite_code_attempts',
    'select * from public.invite_code_attempts',
    'select public.record_invite_code_attempt(true)',
    'select public.record_invite_code_attempt(false)',
    'select * from public.invite_code_attempt_gate()'
  ];
  i int;
begin
  for i in 1..array_length(stmts, 1) loop
    perform t0127.expect_eq(t0127.denied(stmts[i]), 'denied', 'G1.' || i, 'as authenticated: ' || stmts[i]);
  end loop;
end
$$;
-- positive control: as authenticated the SECURITY DEFINER path still works (this is the only way to change the counters)
select t0127.expect_eq(t0127.status(20, 'ZZ321'), 'not_found', 'G2a', 'as authenticated: resolve_invite_code works (a wrong code returns not_found)');
reset role;
select t0127.expect_eq(t0127.failed(20)::text, '1', 'G2b', 'the failed attempt was recorded through the security definer function (failed_attempts = 1)');
select t0127.as_user(20);
set role authenticated;
select t0127.expect_eq(t0127.status(20, 'AB234'), 'found', 'G2c', 'as authenticated: resolve of a valid code works');
select t0127.expect_eq(t0127.try_join(20, 'AB234'), 'OK', 'G2d', 'as authenticated: join_trip_via_code works after the resolve');
reset role;
select t0127.expect((select resolved_trip_id = t0127.tid(1) and resolved_code = 'AB234' and resolved_at is not null from public.invite_code_attempts where user_id = t0127.uid(20)),
  'G2e', 'the remembered trip, code and time were written by the resolve (visible as the table owner)');

select t0127.as_user(null);
set role anon;
do $$
declare
  stmts text[] := array[
    'update public.invite_code_attempts set failed_attempts = 0',
    'update public.invite_code_attempts set resolved_trip_id = null, resolved_code = null, resolved_at = now()',
    'insert into public.invite_code_attempts (user_id) values (''00000000-0000-4000-8000-000000000020'')',
    'delete from public.invite_code_attempts',
    'select * from public.invite_code_attempts',
    'select public.record_invite_code_attempt(true)',
    'select * from public.invite_code_attempt_gate()'
  ];
  i int;
begin
  for i in 1..array_length(stmts, 1) loop
    perform t0127.expect_eq(t0127.denied(stmts[i]), 'denied', 'G3.' || i, 'as anon: ' || stmts[i]);
  end loop;
end
$$;
reset role;

-- ---------------------------------------------------------------------------------------------------------------------
-- P1-P5 PLAN INSPECTION: EXPLAIN (VERBOSE, COSTS OFF) of the two table queries of v3.1's join, as PREPAREd statements, under a forced
-- generic plan and a forced custom plan. Shows which relations and columns each uses and what it is keyed by. A plan is not a proof about the
-- values bound: that the bound values are stored ones is shown by T11a/T11e/T11f (the text) and by reading. P5 is a control: v3's single
-- query with the SENT code as a parameter, to see whether the planner derives a condition on trips.invite_code from it (equality
-- propagation): printed, not asserted, because what PostgreSQL does is the thing being observed.
-- ---------------------------------------------------------------------------------------------------------------------
do $$
declare
  u text := t0127.uid(31)::text;
  trip text := t0127.tid(1)::text;
  s1 text := 'prepare t0127_s1(uuid) as select a.resolved_trip_id, a.resolved_code from public.invite_code_attempts a where a.user_id = $1 and a.resolved_at > now() - interval ''24 hours''';
  s3 text := 'prepare t0127_s3(uuid, text) as select t.id from public.trips t where t.id = $1 and t.invite_code = $2';
  s5 text := 'prepare t0127_s5(uuid, text) as select t.id from public.invite_code_attempts a join public.trips t on t.id = a.resolved_trip_id where a.user_id = $1 and a.resolved_at > now() - interval ''24 hours'' and a.resolved_code = $2 and t.invite_code = a.resolved_code';
  g1 text; c1 text; g3 text; c3 text; g5 text; c5 text;
begin
  g1 := t0127.explain_prepared(s1, format('execute t0127_s1(%L)', u), 'force_generic_plan');
  c1 := t0127.explain_prepared(s1, format('execute t0127_s1(%L)', u), 'force_custom_plan');
  g3 := t0127.explain_prepared(s3, format('execute t0127_s3(%L, %L)', trip, 'AB234'), 'force_generic_plan');
  c3 := t0127.explain_prepared(s3, format('execute t0127_s3(%L, %L)', trip, 'AB234'), 'force_custom_plan');
  g5 := t0127.explain_prepared(s5, format('execute t0127_s5(%L, %L)', u, 'ZZ999'), 'force_generic_plan');
  c5 := t0127.explain_prepared(s5, format('execute t0127_s5(%L, %L)', u, 'ZZ999'), 'force_custom_plan');
  raise notice 'INFO  P1-generic  step 1 (keyed by user id):%', E'\n' || g1;
  raise notice 'INFO  P2-custom   step 1:%', E'\n' || c1;
  raise notice 'INFO  P3-generic  step 3 (keyed by trip id and the stored code):%', E'\n' || g3;
  raise notice 'INFO  P4-custom   step 3:%', E'\n' || c3;
  raise notice 'INFO  P5-generic  CONTROL, v3''s single query with the sent code as $2:%', E'\n' || g5;
  raise notice 'INFO  P5-custom   CONTROL:%', E'\n' || c5;
  perform t0127.expect(g1 ~ 'invite_code_attempts' and g1 !~ '\mtrips\M' and g1 ~ 'user_id = \$1' and g1 !~ '\$2',
    'P1', 'generic plan of step 1: reads invite_code_attempts only (no trips), by user_id = $1, no other parameter');
  perform t0127.expect(c1 ~ 'invite_code_attempts' and c1 !~ '\mtrips\M' and c1 ~ 'user_id' and position(u in c1) > 0,
    'P2', 'custom plan of step 1: reads invite_code_attempts only, by the user id');
  perform t0127.expect(g3 ~ '\mtrips\M' and g3 !~ 'invite_code_attempts' and g3 ~ '\$1' and g3 ~ '\$2' and g3 !~ '\$3'
                       and g3 ~ '(id = \$1|invite_code = \$2)',
    'P3', 'generic plan of step 3: reads trips only, with the trip id ($1) and the stored code ($2) as its only parameters');
  perform t0127.expect(c3 ~ '\mtrips\M' and c3 !~ 'invite_code_attempts' and c3 !~ 'ZZ999',
    'P4', 'custom plan of step 3: reads trips only; the sent code (ZZ999 in this run) appears in no plan');
  perform t0127.expect(g5 is not null and c5 is not null,
    'P5', 'control ran: see the INFO lines. Does v3''s query shape give trips a condition on invite_code = $2 (the sent code)? ' ||
          (g5 ~ 'invite_code = \$2')::text || ' (true = Second Opinion''s equality-propagation point is real for this server version; false = not seen here)');
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Timing: informational only. No pass or fail, and no claim: one local sample says nothing about a network attacker, and v3 does not claim equal time.
-- ---------------------------------------------------------------------------------------------------------------------
select t0127.as_user(12);
do $$
declare
  t0 timestamptz; a interval; b interval; i int; n int := 3000;
begin
  t0 := clock_timestamp();
  for i in 1..n loop begin perform public.join_trip_via_code('ZZ999'); exception when others then null; end; end loop;
  a := clock_timestamp() - t0;
  t0 := clock_timestamp();
  for i in 1..n loop begin perform public.join_trip_via_code('CD567'); exception when others then null; end; end loop;
  b := clock_timestamp() - t0;
  raise notice 'INFO  TIMING  % direct joins by one account: UNKNOWN code took %, EXISTING code of another trip took % (a sample, not an assertion, not a claim)', n, a, b;
end
$$;

do $$
declare n int;
begin
  select count(*) into n from t0127.results;
  raise notice 'RESULT: ALL % CHECKS PASSED (main run, v3.1 applied)', n;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Optional: UNDO round trip. Only when apply_all.sh passes -v undo_file=<path> -v mig_file=<path>.
-- ---------------------------------------------------------------------------------------------------------------------
\if :{?undo_file}
\echo 'UNDO round trip: applying the UNDO file'
begin;
\i :undo_file
commit;
select t0127.expect(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invite_code_attempts'
                                and column_name in ('resolved_trip_id', 'resolved_at', 'resolved_code')),
  'U1', 'after UNDO: the three columns are gone');
select t0127.fp_expect('', '', 'U6',
  'after UNDO the fingerprint of schema public (every function: body hash, security definer flag, settings, ACL, owner) and of invite_code_attempts is IDENTICAL to the one taken before 0127: the three function bodies are the old ones, byte for byte (by hash)');
select t0127.focus_each('pre_focus', 'U6.f',
  'after UNDO, property by property, equals the value before 0127 (invite_code_attempts: relrowsecurity, relforcerowsecurity, relacl, owner, policies, attacl of each column; the five functions: proacl, owner, prosecdef, proconfig, md5(prosrc), volatility, result, arguments)');
select t0127.focus_expect('pre_focus', '', 'U6.fa', 'after UNDO: no property of the focus fingerprint differs from before 0127 (aggregate)');
select t0127.expect_eq(t0127.status(21, 'ZZ701'), 'not_found', 'U2a', 'after UNDO: user 21 guesses wrong once');
select t0127.expect_eq(t0127.status(21, 'ZZ702'), 'not_found', 'U2b', 'after UNDO: and again (failed_attempts = 2)');
select t0127.expect_eq(t0127.status(21, 'AB234'), 'found', 'U2c', 'after UNDO: then resolves a valid code');
select t0127.expect_eq(t0127.failed(21)::text, '0', 'U2d',
  'after UNDO: the success RESETS failed_attempts again (0074 behaviour = the v1 exploit): so test T6c would FAIL on the old code');
select t0127.expect_eq(t0127.try_join(22, 'AB234'), 'OK', 'U3', 'after UNDO: a direct join with the right code and no resolve works again (0074 behaviour)');
select t0127.expect_eq(t0127.try_join(23, 'ZZ999'), 'invalid invite code | P0001', 'U4', 'after UNDO: wrong-code error text is the same');
\if :{?mig_file}
\echo 'UNDO round trip: re-applying 0127 v3'
begin;
\i :mig_file
commit;
select t0127.expect((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'invite_code_attempts' and column_name in ('resolved_trip_id', 'resolved_at', 'resolved_code')) = 3,
  'U5a', 'after re-applying v3: the three columns are back');
select t0127.expect_eq(t0127.status(24, 'ZZ801'), 'not_found', 'U5b', 'after re-applying v3: user 24 guesses wrong once');
select t0127.expect_eq(t0127.status(24, 'AB234'), 'found', 'U5c', 'after re-applying v3: user 24 resolves a valid code');
select t0127.expect_eq(t0127.failed(24)::text, '1', 'U5d', 'after re-applying v3: the success no longer resets failed_attempts');
select t0127.expect_eq(t0127.try_join(25, 'AB234'), 'invalid invite code | P0001', 'U5e', 'after re-applying v3: a direct join without a resolve is refused again');
select t0127.expect(not has_function_privilege('authenticated', 'public.record_invite_code_attempt(boolean)', 'EXECUTE'), 'U5f',
  'after UNDO and re-apply: record_invite_code_attempt is still closed to authenticated');
select t0127.fp_expect('function', 'join_trip_via_code, record_invite_code_attempt, resolve_invite_code', 'U5g',
  'after UNDO and re-apply: again exactly the same three functions differ from the pre-0127 fingerprint (no other function was touched by either file)');
select t0127.focus_expect('post_focus', '', 'U7',
  'after UNDO and re-apply: the focus fingerprint equals the one taken right after the first apply (every property of invite_code_attempts and of the five functions)');
select t0127.expect_eq(t0127.status(45, 'JK678'), 'found', 'U5h', 'after re-apply: user 45 resolves trip five');
select t0127.expect(t0127.rotate(51, 5) <> 'JK678', 'U5i', 'its owner rotates the code (a new, different code)');
select t0127.expect_eq(t0127.try_join(45, 'JK678'), 'invalid invite code | P0001', 'U5j', 'after re-apply: the old code, after the rotation, is refused (the v3 binding is in force again)');
\endif
do $$
declare n int;
begin
  select count(*) into n from t0127.results;
  raise notice 'RESULT: ALL % CHECKS PASSED (including the UNDO round trip)', n;
end
$$;
\endif
\o
