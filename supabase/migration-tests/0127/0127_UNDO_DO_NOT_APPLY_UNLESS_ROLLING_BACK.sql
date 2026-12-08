-- UNDO for 0127 v3.1 (DRAFT; NOT APPLIED; DO NOT APPLY UNLESS ROLLING BACK, and only when the owner says so). It is the same file as v3's UNDO
-- apart from this header: v3.1 changed only the body of join_trip_via_code, and the UNDO replaces that body with the repo's anyway.
-- Restores the three replaced functions to the repo's previous definitions, byte for byte:
--   record_invite_code_attempt(boolean)   = 0074 l.361-381
--   resolve_invite_code(text)             = 0086 l.111-158
--   join_trip_via_code(text, uuid, text)  = 0074 l.446-466
-- (the only text difference from the repo: 0074 says `create function`, here it is `create or replace function`, because the
-- function already exists). Then drops the three columns 0127 added (this deletes only the remembered-resolve values).
-- WARNING: applying this RE-OPENS the hole: direct join_trip_via_code calls skip the throttle again, and a success refills the
-- guess budget again. The grants/revokes 0127 re-stated need no undo: they restate what 0074 already set (no privilege was widened).
-- Order matters: restore the functions first, then drop the columns they referenced. Run it in one transaction (psql -1). It also works
-- from a half-applied 0127 (every column drop is IF EXISTS; every function statement is create or replace).
-- Not restorable: the dropped columns leave a gap in the table's internal column numbers (attnum); that is invisible to every query.
-- static_check.py proves the three bodies below equal the repo's (see STATIC-CHECK.txt).
-- What the test script compares after apply + UNDO (test_0127.sql U6, U6.f.*; apply_all.sh X1, X3), against a snapshot taken before 0127:
--   for invite_code_attempts: relrowsecurity, relforcerowsecurity, table ACL (relacl), column ACLs (pg_attribute.attacl), policies
--   (pg_policies, with command, roles and expressions), owner;
--   for record_invite_code_attempt, resolve_invite_code, join_trip_via_code, invite_code_attempt_gate and join_trip_member_internal:
--   proacl, owner, prosecdef, proconfig (search_path), md5(prosrc); and the same five properties of every other function in schema public.

-- record_invite_code_attempt: 0074 body.
create or replace function public.record_invite_code_attempt(p_success boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  if p_success then
    update invite_code_attempts set failed_attempts = 0 where user_id = v_uid;
  else
    update invite_code_attempts
    set failed_attempts = failed_attempts + 1,
        lifetime_failures = lifetime_failures + 1
    where user_id = v_uid;
  end if;
end;
$$;

-- resolve_invite_code: 0086 body.
create or replace function public.resolve_invite_code(p_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_trip trips;
  v_gate record;
  v_already_member boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_gate from invite_code_attempt_gate();
  if not v_gate.allowed then
    return json_build_object('status', 'throttled');
  end if;

  select * into v_trip from trips where invite_code = v_code;

  if v_trip.id is null then
    perform record_invite_code_attempt(false);
    return json_build_object('status', 'not_found');
  end if;

  perform record_invite_code_attempt(true);

  select exists (
    select 1 from trip_members where trip_id = v_trip.id and user_id = v_uid
  ) into v_already_member;

  return json_build_object(
    'status', 'found',
    'trip_id', v_trip.id,
    'name', v_trip.name,
    'already_member', v_already_member,
    -- Null for someone already on the trip: they're redirected straight
    -- through, so building the card would be a wasted roster-and-lists query
    -- on every one of those resolves.
    'preview', case
      when v_already_member then null
      else preview_trip_by_token(v_trip.share_token)
    end
  );
end;
$$;

-- join_trip_via_code: 0074 body.
create or replace function public.join_trip_via_code(
  p_code text,
  p_member_id uuid default null,
  p_display_name text default null
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select id into v_trip_id from trips where invite_code = v_code;
  if v_trip_id is null then raise exception 'invalid invite code'; end if;

  return join_trip_member_internal(v_trip_id, p_member_id, p_display_name);
end;
$$;

alter table public.invite_code_attempts drop column if exists resolved_trip_id, drop column if exists resolved_at, drop column if exists resolved_code;
