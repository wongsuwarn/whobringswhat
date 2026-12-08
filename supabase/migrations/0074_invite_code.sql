-- Short, human-sayable invite code — a second way to join a trip alongside
-- the existing long share_token link. It gets its OWN capability column,
-- same reasoning as debrief_token (0056) and why rotate_share_token exists:
-- resetting one capability must never silently affect another. The invite
-- code is the third member of that family (share_token, debrief_token,
-- invite_code).
--
-- Permanent, no expiry: 5 characters from a 31-character alphabet (no I/L/O/
-- 0/1, to avoid characters that are read-aloud-ambiguous) is ~28.6 million
-- combinations — the accepted safety margin for a code that never rotates on
-- its own. Minted on demand (mint_invite_code), never a column default, so
-- create_demo_trip/create_demo_event/clone_trip keep minting trips with no
-- code until a member actually asks for one.

alter table trips
  add column invite_code text,
  add constraint trips_invite_code_shape
    check (invite_code is null or invite_code ~ '^[A-Z0-9]{5}$');

-- NULLs are distinct in a Postgres unique index, so every trip that never
-- mints a code coexists fine.
create unique index trips_invite_code_key on trips (invite_code);

-- Per-account attempt counter for the authenticated resolve path only — the
-- anonymous preview (preview_by_invite_code) is deliberately unthrottled,
-- since there is no stable per-visitor identity to key a counter on anyway,
-- and everything it can expose is low-stakes and non-actionable.
create table invite_code_attempts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null default now(),
  failed_attempts int not null default 0,
  lifetime_failures int not null default 0
);

alter table invite_code_attempts enable row level security;
revoke all on invite_code_attempts from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Code generation
-- ---------------------------------------------------------------------------

-- Internal only (revoked below): random 5-char code over the invite
-- alphabet, regenerated on a uniqueness clash or a denylist hit. The
-- denylist is a small, cheap check against obvious profanity spellable in
-- this alphabet (it contains F, U, C, K, S, H, T) — not exhaustive, just the
-- uncontroversial cases.
create function public.generate_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_denylist text[] := array['FUCK', 'CUNT', 'TWAT', 'ARSE', 'WANK', 'CRAP', 'SHAG'];
  v_code text;
  v_bad boolean;
  v_word text;
  v_i int;
begin
  loop
    v_code := '';
    for v_i in 1..5 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;

    v_bad := false;
    foreach v_word in array v_denylist loop
      if v_code like '%' || v_word || '%' then
        v_bad := true;
        exit;
      end if;
    end loop;

    exit when not v_bad and not exists (
      select 1 from trips where invite_code = v_code
    );
  end loop;

  return v_code;
end;
$$;

revoke all on function public.generate_invite_code() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Shared join body — lifted out of join_trip_via_token so the link and code
-- paths call identical logic and can never drift. NO capability check of its
-- own: it trusts a raw trip id, so it must never be directly callable —
-- revoked from public/anon/authenticated immediately below, matching the
-- precedent at 0068 (ops_metrics/record_ops_snapshot). A security-definer
-- function reachable by any authenticated user over PostgREST here would let
-- anyone add themselves to any trip by id, bypassing the invite mechanism
-- entirely. Body is join_trip_via_token's (0069), token resolution stripped
-- out.
create function public.join_trip_member_internal(
  p_trip_id uuid,
  p_member_id uuid,
  p_display_name text
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member trip_members;
  v_my_color text := (
    select avatar_color from trip_members
    where user_id = v_uid and avatar_color is not null limit 1
  );
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- Already joined: idempotent, hand back the existing membership.
  select * into v_member from trip_members
  where trip_id = p_trip_id and user_id = v_uid;
  if found then return v_member; end if;

  if p_member_id is not null then
    -- "That's me": link this account to a named member nobody owns yet.
    -- Never a dependent — they don't pack their own bag, let alone sign in.
    update trip_members
    set user_id = v_uid,
        avatar_color = coalesce(v_my_color, avatar_color)
    where id = p_member_id and trip_id = p_trip_id
      and user_id is null and not is_dependent
    returning * into v_member;
    if not found then
      raise exception 'that name is already taken';
    end if;
  else
    if coalesce(trim(p_display_name), '') = '' then
      raise exception 'name is required';
    end if;
    insert into trip_members (trip_id, user_id, display_name, person_key, avatar_color)
    values (p_trip_id, v_uid, trim(p_display_name),
            mint_or_reuse_person_key(v_uid), v_my_color)
    returning * into v_member;
  end if;

  return v_member;
end;
$$;

revoke all on function public.join_trip_member_internal(uuid, uuid, text) from public, anon, authenticated;

-- join_trip_via_token: signature is byte-for-byte 0069's (do not change the
-- parameter list — its grant was made once and survives create or replace
-- only while the signature is unchanged). Body now just resolves the token
-- and delegates.
create or replace function public.join_trip_via_token(
  p_token uuid,
  p_member_id uuid default null,
  p_display_name text default null
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select id into v_trip_id from trips where share_token = p_token;
  if v_trip_id is null then raise exception 'invalid invite link'; end if;

  return join_trip_member_internal(v_trip_id, p_member_id, p_display_name);
end;
$$;

-- ---------------------------------------------------------------------------
-- Mint / rotate / clear — owner-only for rotate/clear, any member for mint,
-- same permission shape as the existing share_token / debrief_token trio.
-- ---------------------------------------------------------------------------

-- Any trip member may call it (same bar as copying the existing invite
-- link). Idempotent: an existing code is returned as-is rather than
-- regenerated, so tapping "show the code" twice doesn't invalidate a code
-- someone already read out loud a minute ago.
create function public.mint_invite_code(p_trip_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  select invite_code into v_code from trips where id = p_trip_id;
  if v_code is not null then
    return json_build_object('invite_code', v_code);
  end if;

  loop
    v_code := generate_invite_code();
    begin
      update trips set invite_code = v_code where id = p_trip_id;
      exit;
    exception when unique_violation then
      -- Lost a race with a concurrent mint on another trip; try again.
      continue;
    end;
  end loop;

  return json_build_object('invite_code', v_code);
end;
$$;

grant execute on function public.mint_invite_code(uuid) to authenticated;

-- Owner-only, same shape as rotate_share_token (0027) / rotate_debrief_token
-- (0056): resetting the code locks out everyone who holds the old one, which
-- is exactly the point.
create function public.rotate_invite_code(p_trip_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from trip_members
    where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'only the trip owner can reset the invite code';
  end if;

  loop
    v_code := generate_invite_code();
    begin
      update trips set invite_code = v_code where id = p_trip_id;
      exit;
    exception when unique_violation then
      continue;
    end;
  end loop;

  return json_build_object('invite_code', v_code);
end;
$$;

grant execute on function public.rotate_invite_code(uuid) to authenticated;

create function public.clear_invite_code(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from trip_members
    where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'only the trip owner can clear the invite code';
  end if;

  update trips set invite_code = null where id = p_trip_id;
end;
$$;

grant execute on function public.clear_invite_code(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Anonymous preview — deliberately minimal. A code-holder should be
-- motivated to sign up (name, dates, weather) but see nothing personal: no
-- member names, no items, no lists. This is strictly less than
-- preview_trip_by_token's shape, on purpose — do not fold this into that
-- function or grow it to match.
--
-- postcode is returned here for a trusted SERVER-SIDE caller only, so the
-- eventual preview page can call getTripWeather() (src/lib/weather.ts)
-- without a client round trip. Callers must NEVER forward this field to the
-- browser for an anonymous request — only the resulting forecast may leave
-- the server. No attempt-counter here: unlike resolve_invite_code below,
-- there is no stable per-visitor identity to throttle on, and the accepted
-- trade is that this reopens code-guessability for the preview only —
-- judged acceptable because everything it exposes is low-stakes and
-- non-actionable (no join, no write).
create function public.preview_by_invite_code(p_code text)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'name', t.name,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'date_precision', t.date_precision,
    'postcode', t.postcode
  )
  from trips t
  where t.invite_code = upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
$$;

grant execute on function public.preview_by_invite_code(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Throttle: 10 failed resolve attempts / 15 min / account, reset to zero on
-- any success, window escalates to 1 hour past ~50 lifetime failures. No
-- automatic lockout — that would itself be an abuse vector. Both halves are
-- internal (revoked below): resolve_invite_code is the only caller.
-- ---------------------------------------------------------------------------

-- Reads (and lazily resets) the current window; does not record an attempt.
-- Called before the code lookup so a throttled caller never even reaches it.
create function public.invite_code_attempt_gate()
returns table (allowed boolean, failed_attempts int, lifetime_failures int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_window interval;
  v_row invite_code_attempts;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  insert into invite_code_attempts (user_id) values (v_uid)
  on conflict (user_id) do nothing;

  select * into v_row from invite_code_attempts where user_id = v_uid for update;

  v_window := case when v_row.lifetime_failures >= 50
    then interval '1 hour' else interval '15 minutes' end;

  if now() - v_row.window_started_at > v_window then
    update invite_code_attempts
    set window_started_at = now(), failed_attempts = 0
    where user_id = v_uid
    returning * into v_row;
  end if;

  return query select v_row.failed_attempts < 10, v_row.failed_attempts, v_row.lifetime_failures;
end;
$$;

revoke all on function public.invite_code_attempt_gate() from public, anon, authenticated;

-- Records the outcome after the lookup. A normal `return` (not `raise`) from
-- resolve_invite_code is what lets this commit on a wrong code — a raising
-- resolver would roll the failed-attempt increment back with the rest of
-- the transaction, and couldn't actually count anything.
create function public.record_invite_code_attempt(p_success boolean)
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

revoke all on function public.record_invite_code_attempt(boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Resolve / join by code — authenticated only, unlike the anonymous preview
-- above: this is what makes per-account rate-limiting possible at all, since
-- every RPC in this app runs server-side and Postgres would otherwise only
-- ever see Vercel's own egress IP for every visitor combined.
-- ---------------------------------------------------------------------------

-- Returns a status object rather than raising, so a wrong code still commits
-- its failed-attempt increment (see record_invite_code_attempt above). Also
-- reports whether the caller is already a member, mirroring how the
-- join/[token] page already redirects an already-joined member straight
-- through.
create function public.resolve_invite_code(p_code text)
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
    'already_member', v_already_member
  );
end;
$$;

grant execute on function public.resolve_invite_code(text) to authenticated;

-- Re-validates the code itself rather than trusting a trip id passed from
-- the browser, then delegates to the same shared join body as
-- join_trip_via_token, so behaviour (idempotence, the never-a-dependent
-- rule) stays identical between the link and code paths. No throttle here —
-- that's resolve_invite_code's job; the normal flow always resolves first.
create function public.join_trip_via_code(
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

grant execute on function public.join_trip_via_code(text, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Self-service unclaim. There is currently no way to undo a mis-claim:
-- join_trip_via_token/join_trip_via_code permanently set trip_members.user_id,
-- and the only existing tool (remove_trip_member) destructively deletes the
-- whole row and its history. This clears the account link back to exactly
-- the state an invited-but-unclaimed member starts in (user_id, person_key
-- and avatar_color all null — see add_trip_member, 0013) WITHOUT deleting
-- the row — every item, claim and history attached to it survives. Only the
-- linked account itself can call it, on its own claimed row only: no
-- trip-owner override, since the owner might not be able to tell anyway
-- whether a claim is incorrect.
create function public.release_my_trip_membership(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  update trip_members
  set user_id = null, person_key = null, avatar_color = null
  where id = p_member_id and user_id = v_uid;

  if not found then
    raise exception 'not your membership to release';
  end if;
end;
$$;

grant execute on function public.release_my_trip_membership(uuid) to authenticated;
