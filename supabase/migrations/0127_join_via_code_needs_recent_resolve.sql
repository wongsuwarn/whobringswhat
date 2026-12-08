-- 0127 (v3.1): join_trip_via_code only joins the trip this account has just resolved through the throttled resolve_invite_code, and only
-- while the code it resolved is still that trip's code. A successful resolve no longer refills the account's guess budget.
-- (Who Brings What, RLS review BLOCK 1; v1 drafted 11 Nov 2026, v2 on 12 Nov after two reviews, v3 on 13 Nov after a third, v3.1 on 13 Nov
-- after a fourth.)
-- STATUS: DRAFT. NOT APPLIED by anyone, anywhere. Not tested against a database (the author had no Postgres). Not in the repo.
--
-- WHAT CHANGED FROM v3 TO v3.1, AND WHY. One function body (join_trip_via_code) and the wording of this header. Nothing else.
-- A reviewer (Second Opinion, 13 Nov 2026) found that v3's claim "the code sent is only compared in memory" was not proven. v3's join was ONE
-- query whose WHERE held `a.resolved_code = v_code` and `t.invite_code = a.resolved_code`. A planner may treat two such equalities as a chain
-- and derive `t.invite_code = v_code`, which would let it search trips through the index on invite_code with the code the caller sent.
-- Whether PostgreSQL does that for v3's query was not shown; v3.1 does not depend on the answer. The query is split so that the sent code is
-- in no query at all:
--   (1) read the caller's own remembered resolve (trip id and code), if it is under 24 hours old: keyed by the caller's user id only;
--   (2) in PL/pgSQL, not in SQL: refuse unless that stored code exists and equals the code sent (after the same normalisation);
--   (3) read the remembered trip by its id AND by the STORED code (not the sent one): a rotation, a clear or a deletion leaves no row.
-- Then `return join_trip_member_internal(...)` as before. Every case (no row, stale row, different code, rotated code, cleared code, deleted
-- trip, normalisation) ends as in v3: same error text 'invalid invite code', same SQLSTATE, same return value for the success.
-- Kept from v3 (D): the removal of the success reset, the three columns, the revokes, search_path = public, pg_temp, the binding of the
-- remembered resolve to the resolved code and trip id, the 24-hour limit, resolve_invite_code and record_invite_code_attempt as they were,
-- and the UNDO (it still restores the three old bodies byte for byte and drops the three columns).
--
-- THE CLAIM THIS FILE MAKES, AND NOT MORE.
--  * No SQL statement that reads a table in join_trip_via_code contains the code the caller sent, or anything computed from it. The two
--    queries use only auth.uid() and values read from the caller's own row (v_rt, v_rc). The sent code (v_code) is used in two places that
--    PL/pgSQL evaluates itself without reading any table: its normalisation, and one comparison with the account's own stored value
--    (v_rc). An index can only be used with a value that is in the query; the sent code is in none.
--  * It does NOT claim equal timing in every case. A call whose code differs from the stored one leaves at step (2), before the second
--    query, so it is faster than a call that goes on. That early exit is an oracle only about a value the caller already holds: whether
--    the code it sent equals the code it resolved. Nothing here measures the difference; over a network it is far below the noise, but it
--    is not zero.
--  * After step (3) the caller is authorised for that one trip (it resolved it through the throttle and the trip still has that code).
--    From there join_trip_member_internal's errors ('that name is already taken', 'name is required') and its idempotent return for an
--    existing member say something about membership and name-claimability of THAT trip only.
--
-- WHAT CHANGED FROM v2 TO v3 (kept; from the third review). v2's join compared the code it was sent with the remembered trip's CURRENT code,
-- charged no failure for a wrong one, and the remembered resolve lasts 24 hours. If the trip's host rotated the code (rotate_invite_code,
-- 0074 l.221-251) inside those 24 hours, an account that had resolved the OLD code could call join_trip_via_code directly, as often as it
-- liked, with guesses at the NEW code, uncounted. v3 binds the remembered resolve to the code that was resolved:
--   * invite_code_attempts gets a third nullable column, resolved_code text. resolve_invite_code sets resolved_trip_id, resolved_code
--     (the normalised code: upper case, spaces and hyphens removed, the same form the trips row stores) and resolved_at together, in one
--     UPDATE, at a successful resolve.
--   * join_trip_via_code joins only if, on the caller's own row: resolved_at is within 24 hours; resolved_code equals the code sent
--     (after the same normalisation); and the remembered trip's CURRENT invite_code still equals resolved_code. After a rotation or a
--     clear those cannot all hold, so the join fails with the same 'invalid invite code' as any wrong code, and the account must resolve
--     again, through the throttle. The code sent is compared only with the account's own stored resolved_code, never with the trip's
--     current code.
--   * Why a column on invite_code_attempts and not a change to rotate_invite_code or to trips: binding to the code itself covers every
--     way a code can change (rotate, clear then mint, a manual edit by the database owner) in the one place that checks it, and touches
--     no hot table and no further live function. REVIEW-PACK.md section 5 lists the alternatives that were weighed.
--
-- THE HOLE (unchanged from v1). 0074 left join_trip_via_code without the attempt gate ("No throttle here: that's resolve_invite_code's
-- job; the normal flow always resolves first", 0074 l.444-445). But join_trip_via_code is granted to every authenticated user (0074
-- l.468), so a script holding any free account can call it DIRECTLY with guessed codes, skipping the resolver and its throttle. A code
-- is 2 letters + 3 digits (0086), about 271,000 possibilities; a right guess makes the caller a member of someone else's gathering,
-- who can then read every guest's name, RSVP and dietary needs.
--
-- THE FIX, in three parts.
-- (a) resolve_invite_code already counts failures per account (10 failures / 15 min, 1 hour past ~50 lifetime failures). On every
--     SUCCESSFUL resolve it now also remembers which trip this account resolved, with which code, and when (three new nullable columns
--     on invite_code_attempts). join_trip_via_code joins only that trip, only with that code, only while the trip still has that code,
--     and only if the resolve was in the last 24 hours. A direct join with a guessed code fails with the same 'invalid invite code'
--     as a wrong code.
-- (b) (v2, Security, material.) 0074's record_invite_code_attempt(true) did `failed_attempts = 0` on any success (0074 l.372-373). Any
--     free account can create a trip and so owns one valid code, so it could make 9 wrong guesses, resolve its own code, and get a fresh
--     budget of 10: the throttle, and (a) with it, did nothing. Now record_invite_code_attempt(true) changes nothing: a success no
--     longer resets failed_attempts. The ONLY thing that resets failed_attempts is the existing time-window reset inside
--     invite_code_attempt_gate (0074 l.344-349), which this migration does not touch. Exactly one line of that function's body
--     changed: `update invite_code_attempts set failed_attempts = 0 where user_id = v_uid;` became `null;`.
-- (c) TIMING, as far as it is true (see THE CLAIM above). join_trip_via_code does no database search keyed by the code sent: its first
--     query is keyed by the caller's own account (primary key of invite_code_attempts), its second by the remembered trip's id and the
--     stored code. What a caller can learn from a join: whether the code it sent equals a code it already resolved (the early exit), and
--     whether that trip still has that code (a rotation or a clear makes the join fail at step (3)). Both are questions about a code the
--     caller already holds and a trip it already resolved.
--
-- TRUSTED STATE (review finding 2). invite_code_attempts has RLS on and NO policy (0074 l.35), and every table privilege revoked from anon
-- and authenticated (0074 l.36). Columns added later inherit only the table-level privileges, which are already none for those roles.
-- This migration still re-states the revokes explicitly (table level AND the three new columns), so the file proves itself and also
-- repairs any grant that crept in on the live database since 0074 (unknown: the repo cannot show the live state). The new columns and
-- the counters can then only be written by the SECURITY DEFINER functions below (owner), or by service_role / the database owner
-- (trusted, server side only). Execute on the two helpers (record_invite_code_attempt, invite_code_attempt_gate) is re-revoked from
-- public, anon, authenticated; no app code calls either helper (only resolve_invite_code does, and that is security definer).
--
-- ALSO CHANGED (v2, Second Opinion hardening): the three replaced functions use `set search_path = public, pg_temp` (pg_temp last)
-- instead of `set search_path = public`. Nothing else in their configuration changes. This only helps if no untrusted role can create
-- objects in schema public: unknown on the live project (TEST-PLAN.md "After applying" has the query).
--
-- ACCEPTED LIMITS OF THE BINDING (B). LIMITS.md has each in full, with probabilities, costs and tests.
--  1. SAME-TRIP STRING RESTORATION. The remembered resolve is bound to the code STRING and the trip id, not to a "generation". If a trip's
--     code is changed and then comes back as exactly the same string within 24 hours of the account's resolve, that remembered resolve
--     works again (clear then mint, rotate then rotate, or a manual edit). A new code is drawn from 23 x 23 x 8 x 8 x 8 = 270,848 strings
--     (0086 l.38-53), so one draw gives back one particular old string with probability about 1 in 271,000 if drawn uniformly (the real figure depends on the generator's rejection rules and the codes in use: not computed), and it needs a second change
--     by the host inside the 24 hours. Who gains: only the account that resolved that very code, through the throttle, in the last 24
--     hours. A code the account never resolved does not work, and another trip holding the old string does not work (the trip id must
--     match). This is NOT revocation by generation. A generation column would put a column on the hot trips table and change
--     rotate_invite_code, clear_invite_code and mint_invite_code (three more live functions, or a trigger on trips), and would still leave
--     limits 2 and 3 below. It is not proposed: the gain is a chance of about 1 in 271,000 per change (uniform-draw estimate) (uniform-draw estimate, not computed against the real generator), the cost is a wider change to the busiest
--     table and to live functions that cannot be tested here. The owner may decide otherwise; the 24-hour literal in join_trip_via_code is
--     the knob that shrinks the window (a behaviour choice, not changed here).
--  2. IN-FLIGHT JOIN. A join that started before a rotation commits can succeed (not limited to one: several in-flight requests, or several accounts that resolved the old code, may each succeed; a successful call is not always a new membership): join_trip_via_code takes no lock on trips, reads
--     the trip at step (3) and writes the membership afterwards. A join that starts after the rotation has committed fails. How close
--     the two can run is a manual two-session test (TEST-PLAN.md section D; not run).
--  3. AFTER AUTHORISATION. For a trip the caller has legitimately resolved (code still current), join_trip_member_internal's errors and
--     its idempotent return for an existing member reveal membership and name-claimability for THAT trip only. Not for any other trip.
--  4. NO CLAIM OF EQUAL TIMING (see THE CLAIM above).
--
-- WHAT THIS DOES NOT FIX (say so):
--  * Minting many free accounts still multiplies the guess rate (each account: 10 failures per 15 min, then per hour). That needs
--    Supabase Auth settings (email confirmation, CAPTCHA, sign-up rate limits) that the repo cannot show: UNKNOWN. AGENTS.md says
--    email confirmation is ON and custom SMTP is configured; the rest is unknown.
--  * preview_by_invite_code (anonymous: name, dates, postcode) stays unthrottled by design (0074 l.285-293). Security rates the
--    anonymous walk of all ~271,000 codes as MATERIAL as its own item. Separate decision (per-IP throttle at the edge, or drop postcode
--    and dates from the anonymous preview).
--  * join_trip_via_code still charges nothing and is not rate limited. A failed join cannot teach a caller anything about a code it did
--    not already resolve, but the call itself is open to any signed-in account (cheap: a primary-key read and an early exit).
--  * Concurrency of the resolve path rests on the row lock the gate takes (`for update`, 0074 l.339), which this migration does not
--    touch. Not verified by a run yet: TEST-PLAN.md has the design.
--  * One remembered trip per account. Resolving trip B overwrites the remembered trip A, so a person with two invite tabs open who
--    submits A's form after B's page rendered gets 'invalid invite code' and must reload A's page (which resolves again). Accepted.
--  * Someone who leaves the join form open for more than 24 hours, or whose host rotates the code while the form is open, or who has the
--    form open at the moment this migration is applied, gets 'invalid invite code' on submit and reloads (the code case is as before:
--    0074's join also refused an old code).
--  * Other security definer functions in the repo keep `set search_path = public` (not changed here).
--
-- NOT ADDITIVE-ONLY IN THE STRICT SENSE: three `create or replace function` on LIVE functions, signatures unchanged (AGENTS.md
-- Migrations: the hazard is the argument type list; unchanged signatures mean existing grants and ACLs survive). Justified exception,
-- accepted by Security's review; say so on the owner's card. No drops, no data changes, no type changes. Three nullable columns are
-- added. rotate_invite_code, mint_invite_code, clear_invite_code, generate_invite_code, join_trip_member_internal and
-- invite_code_attempt_gate are NOT changed.
--
-- RISKS.
--  * A typo in a replaced function breaks joining by code for everyone. Mitigation: unchanged parts are byte-for-byte the repo's
--    (static_check.py proves it); apply in a quiet minute; the undo file is ready.
--  * Behaviour change for honest users: a success no longer clears earlier typos. Someone who typed 4 wrong codes and then the right
--    one has 6 of 10 attempts left until the window (15 min, or 1 hour past ~50 lifetime failures) ends. After 10 wrong codes in
--    a window even a right code shows the 'throttled' page (existing page copy, src/app/join/page.tsx l.107-130).
--  * ADD COLUMN (no default, nullable) is a metadata-only change; it takes a brief ACCESS EXCLUSIVE lock on invite_code_attempts only.
--    No foreign key is added: a deleted trip leaves a dangling id that simply never matches (fails closed), and the hot `trips` table
--    is not locked or touched.
--  * The `add column` has no IF NOT EXISTS on purpose: if a column of that name already exists (unknown definition) the migration fails
--    loudly at its first statement, before anything else has changed. Whether `supabase db push` wraps a migration file in one
--    transaction is UNKNOWN to the author; the first statement is the only one that can fail for that reason. TEST-PLAN.md tests both
--    cases (a failure inside one transaction, and a failure midway with no transaction followed by the undo).
--  * Migration number: the repo's latest is 0126 (main 240a30b). AGENTS.md ("Concurrent branches can race on the next migration
--    number"): before applying, run `supabase migration list` against the linked project and take the next free number if a sibling
--    0127 is already there.
--
-- HOW TO APPLY (the owner only, or a bot with his explicit go; no one has done it): put this file in a branch of the app repo as
-- supabase/migrations/0127_join_via_code_needs_recent_resolve.sql, open a PR, the owner merges, then apply with the AGENTS.md command
--   supabase db push --password "$(grep SUPABASE_DB_PASSWORD .env.local | cut -d= -f2)"
-- No app deploy is needed (the join page already resolves on render, src/app/join/page.tsx; the form joins on submit,
-- src/app/join/actions.ts). Afterwards run the checks in TEST-PLAN.md section "After applying" (proacl, has_table_privilege, the
-- manual tests). Undo: 0127_UNDO_DO_NOT_APPLY_UNLESS_ROLLING_BACK.sql (only if the owner says so; it re-opens the hole).

-- 1. The three remembered-resolve columns. Nullable, no default, no foreign key.
alter table public.invite_code_attempts
  add column resolved_trip_id uuid,
  add column resolved_at timestamptz,
  add column resolved_code text;

-- 2. Trusted state: only the security definer functions (and service_role / the owner) may touch this table. Re-stated explicitly.
revoke all on table public.invite_code_attempts from public, anon, authenticated;
revoke all (resolved_trip_id, resolved_at, resolved_code) on table public.invite_code_attempts from public, anon, authenticated;

-- 3. record_invite_code_attempt: 0074's body, byte for byte, except a success no longer resets failed_attempts.
create or replace function public.record_invite_code_attempt(p_success boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  if p_success then
    -- 0127: a success no longer resets failed_attempts. The only reset is the time-window reset in invite_code_attempt_gate.
    null;
  else
    update invite_code_attempts
    set failed_attempts = failed_attempts + 1,
        lifetime_failures = lifetime_failures + 1
    where user_id = v_uid;
  end if;
end;
$$;

-- 4. resolve_invite_code: 0086's body, byte for byte, plus ONE statement after the successful-attempt record.
create or replace function public.resolve_invite_code(p_code text)
returns json
language plpgsql
security definer
set search_path = public, pg_temp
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

  -- 0127: remember the trip this account has just resolved, the (normalised) code it resolved, and when, for join_trip_via_code.
  update invite_code_attempts
  set resolved_trip_id = v_trip.id, resolved_code = v_code, resolved_at = now()
  where user_id = v_uid;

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

-- 5. join_trip_via_code: 0074's body, except the trip is found through the caller's own remembered resolve instead of by searching
--    for the code. Signature unchanged. v3.1: the code sent (v_code) is in no query; PL/pgSQL compares it with the caller's own
--    stored resolved_code, and the trip is then read by id and by that STORED code.
create or replace function public.join_trip_via_code(
  p_code text,
  p_member_id uuid default null,
  p_display_name text default null
) returns trip_members
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_rt uuid;
  v_rc text;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  -- 0127 v3.1, step 1: the caller's own remembered resolve, if it is under 24 hours old. Keyed by the caller's user id only.
  select a.resolved_trip_id, a.resolved_code into v_rt, v_rc
  from invite_code_attempts a
  where a.user_id = auth.uid()
    and a.resolved_at > now() - interval '24 hours';

  -- Step 2, in PL/pgSQL (not in SQL): no recent resolve, or a code other than the one resolved, gives the same message as a wrong code.
  if v_rc is null or v_rt is null or v_rc is distinct from v_code then raise exception 'invalid invite code'; end if;

  -- Step 3: the remembered trip, by id, if it still has the STORED code. A rotation, a clear or a deletion leaves no row. Stored values only.
  select t.id into v_trip_id from trips t where t.id = v_rt and t.invite_code = v_rc;
  if v_trip_id is null then raise exception 'invalid invite code'; end if;

  return join_trip_member_internal(v_trip_id, p_member_id, p_display_name);
end;
$$;

-- 6. Helpers stay locked: not callable by any signed-in or anonymous caller, only from inside the security definer functions above.
--    Same statements as 0074 l.355 and l.383, re-stated so the file proves it and repairs live drift. (create or replace keeps ACLs.)
revoke all on function public.record_invite_code_attempt(boolean) from public, anon, authenticated;
revoke all on function public.invite_code_attempt_gate() from public, anon, authenticated;
