-- supabase_shim.sql: the minimum of a Supabase project that supabase/migrations/0001..0126 (and 0127 v3.1) need, for a THROWAWAY
-- plain Postgres. NOT RUN YET (the author had no Postgres). Run it ONCE, on an EMPTY database, as the database superuser, BEFORE the
-- migrations, with the same role that will then apply the migrations (so the default privileges below apply to the objects they create).
-- NEVER point this at the live Supabase project. apply_all.sh refuses obvious live targets.
--
-- Where each piece comes from (scan of the repo's migrations, HEAD 240a30b):
--   roles anon, authenticated, service_role .. `to anon`, `to authenticated`, `to service_role` throughout (23, 230, 14 uses)
--   auth.uid() ................................ 320 uses; auth.users ....... 44 mentions (ids, email, created_at, last_sign_in_at read by
--                                               the ops functions, 0068/0085/0092/0121; FK targets since 0001/0069/0074)
--   extension pgcrypto ........................ 0001 l.6 `create extension if not exists "pgcrypto"`; 0122 l.185-192 calls digest() with
--                                               `set search_path = public, extensions` (Supabase keeps pgcrypto in schema `extensions`)
--   storage.buckets, storage.objects, storage.foldername() ... 0052, 0053, 0054, 0111 (an insert into storage.buckets, policies on storage.objects)
--   realtime.messages (RLS on), realtime.topic(), realtime.send(jsonb, text, text, boolean) ... 0077 (policy on realtime.messages), 0078+
--                                               (46 calls of realtime.send, always `payload, 'mutation', topic, true`)
--   default privileges ........................ AGENTS.md l.1587-1598: Supabase grants execute on every new function in `public` directly to
--                                               anon/authenticated/service_role, and 0074 l.36 relies on a default table grant being there to revoke.
--                                               Without this block the privilege tests in test_0127.sql would pass for the wrong reason.
-- No pg_cron, pg_net, vault or publication is referenced by the migrations (cron is a Vercel cron, 0068 l.11).
-- Everything here is an approximation of Supabase. It is NOT Supabase: see TEST-PLAN.md, "Assumptions the first real run must confirm".

\set ON_ERROR_STOP on

-- Roles (Supabase: anon and authenticated are NOLOGIN NOINHERIT; service_role also BYPASSRLS).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

-- Schema for extensions, as on Supabase. Needs the contrib module pgcrypto installed with the server (ASSUMPTION).
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- auth schema: users table (only the columns the migrations read or reference) and auth.uid() reading the session setting that
-- PostgREST sets from the verified JWT. Same body as Supabase's auth.uid().
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key,
  email text,
  created_at timestamptz not null default now(),
  last_sign_in_at timestamptz,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb
);
create or replace function auth.uid() returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- storage schema (0052/0053/0054/0111).
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  created_at timestamptz default now()
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[]
language sql immutable
as $$
  select _parts[1:array_length(_parts, 1) - 1] from (select string_to_array(name, '/') as _parts) s
$$;
grant usage on schema storage to anon, authenticated, service_role;

-- realtime schema (0077 policy on realtime.messages; realtime.send called from the RPCs). send() is a no-op here.
create schema if not exists realtime;
create table if not exists realtime.messages (
  id bigserial primary key,
  topic text,
  extension text,
  payload jsonb,
  event text,
  private boolean default false,
  inserted_at timestamptz not null default now()
);
alter table realtime.messages enable row level security;
create or replace function realtime.topic() returns text
language sql stable
as $$ select nullif(current_setting('realtime.topic', true), '') $$;
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
language plpgsql
as $$ begin null; end $$;
grant usage on schema realtime to anon, authenticated, service_role;
grant execute on function realtime.topic() to anon, authenticated, service_role;

-- Supabase's defaults for the public schema: every NEW table, function and sequence created by the current role is granted to the
-- three API roles (AGENTS.md l.1587-1598). The migrations' own revokes then narrow it, exactly as on the live project.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
-- (PostgreSQL itself also gives PUBLIC execute on new functions unless revoked; that default is left as it is.)

-- Supabase's default search_path for sessions (extensions last): keeps unqualified references the migrations rely on working.
-- Applies to NEW sessions only; apply_all.sh opens a fresh psql per file.
do $$
begin
  execute format('alter database %I set search_path to "$user", public, extensions', current_database());
end
$$;

select 'supabase_shim.sql: done (roles, auth, extensions, storage, realtime, default privileges)' as shim;
