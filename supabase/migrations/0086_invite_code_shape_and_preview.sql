-- Two changes to 0074's invite code, both driven by actually building the
-- front end for it.
--
-- 1. A fixed shape — two letters then three digits ("AB321") — because a code
--    that gets read out loud across a kitchen is parsed by its shape before
--    its characters. "Two letters, three numbers" is a sentence someone can
--    hold in their head; five arbitrary characters is not.
--
-- 2. resolve_invite_code now returns the full join preview, because without
--    it the code flow cannot render the same JoinCard the link flow does.
--
-- ---------------------------------------------------------------------------
-- 1. Code shape
-- ---------------------------------------------------------------------------
--
-- The cost is real and accepted: 23 letters x 23 letters x 8 x 8 x 8 is
-- ~271,000 combinations, down from ~28.6 million. That is only safe because
-- resolve_invite_code (below) is authenticated-only and rate-limited — 10
-- failed attempts per 15 minutes per account, escalating to an hour past 50
-- lifetime failures. Walking 271,000 codes through that gate needs ~40,000
-- account-hours, and every attempt is attributable to a real account. The
-- anonymous preview (preview_by_invite_code) stays guessable by design and
-- stays worth guessing at nothing: a name and some dates.
--
-- The denylist below can no longer match anything — no four-letter word fits
-- in a two-letter prefix. It is kept rather than deleted so that changing the
-- shape again doesn't silently ship without a profanity check.

create or replace function public.generate_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  -- One alphabet, sliced. Same characters as 0074 (no I/L/O/0/1 — the pairs
  -- people mishear or mistype), just drawn from positionally now.
  v_letters text := 'ABCDEFGHJKMNPQRSTUVWXYZ';
  v_digits text := '23456789';
  v_denylist text[] := array['FUCK', 'CUNT', 'TWAT', 'ARSE', 'WANK', 'CRAP', 'SHAG'];
  v_code text;
  v_bad boolean;
  v_word text;
  v_i int;
begin
  loop
    v_code := '';
    for v_i in 1..2 loop
      v_code := v_code || substr(v_letters, 1 + floor(random() * length(v_letters))::int, 1);
    end loop;
    for v_i in 1..3 loop
      v_code := v_code || substr(v_digits, 1 + floor(random() * length(v_digits))::int, 1);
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

-- trips_invite_code_shape stays '^[A-Z0-9]{5}$' rather than tightening to
-- '^[A-Z]{2}[0-9]{3}$': any code already minted under the old shape still
-- works, and nothing is gained by refusing to store one.

-- ---------------------------------------------------------------------------
-- 2. resolve_invite_code returns the preview
-- ---------------------------------------------------------------------------
--
-- 0074 left the code flow one step short of renderable. Its two-tier reveal
-- is right — anonymous callers get name and dates only, and the real card
-- (member names, list names, gap counts) waits behind an authenticated,
-- throttled resolve — but resolve_invite_code returned only trip_id, name and
-- already_member, and there is no other way for the app to obtain that card:
-- `trips` SELECT is `is_trip_member(id)` (0001), so someone holding a working
-- code but not yet a member cannot read the trip's share_token and therefore
-- cannot call preview_trip_by_token themselves.
--
-- Three shapes were considered. Returning share_token so the app could call
-- preview_trip_by_token itself was rejected: it would make holding a code
-- silently confer the link capability, which is the one thing 0074's own
-- header forbids ("resetting one capability must never silently affect
-- another"). A separate preview_by_code function was rejected as a second
-- granted surface that must stay in sync with this one's throttle forever —
-- and if it ever drifted out of the gate it would be an unthrottled
-- member-name oracle over a 271,000-code space. Folding the preview into the
-- resolver keeps one gated entry point, one attempt-counter call, and no new
-- grant.
--
-- This adds NO new read surface, which is what makes it a one-line answer to
-- 0070's "every security definer function must be audited one at a time":
-- the returned shape IS preview_trip_by_token's, already audited there, and
-- it is reached only after the same authentication and the same throttle that
-- already guarded the trip's name. The token is resolved and used entirely
-- inside this function and never returned.
--
-- Signature is unchanged — (text) — so `create or replace` really does
-- replace rather than overload (see AGENTS.md; the hazard is the argument
-- type list, not the returned JSON's keys).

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
