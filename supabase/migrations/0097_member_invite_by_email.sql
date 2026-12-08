-- Per-member invite by email. Captain decisions (2026-08-01,
-- data/wpt-invite-by-email-scope/captain-decisions.md, firstmate repo):
--   automatic-send   — typing an email and submitting "Add person" sends the
--                       invite in the same action, no separate confirm step.
--   visibility        — masked: only the account that entered the email can
--                       see it; other trip members see that an invite was
--                       sent, not the raw address.
--   retention          — discard the entered email once the invitee joins or
--                       the invite is otherwise used. NOTE: narrower than the
--                       decision's literal "used/expires" — this feature has
--                       no expiry mechanic (permanent token, same as
--                       share_token/invite_code), so "used" only ever means
--                       "joined." An email for an invite nobody ever acts on
--                       persists indefinitely; there's no cron in this
--                       project to sweep it, and that's an accepted v1 gap,
--                       not an oversight.
-- Design: data/wpt-invite-by-email-scope/report.md §2 (firstmate repo).
--
-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
--
-- trip_members gains three columns. invite_token mirrors trips.share_token's
-- shape (nullable uuid, unique index — nulls are distinct, so untouched rows
-- coexist fine). invited_email is the raw address entered on the add-person
-- form. invited_by (not in the report's draft — needed to make the masking
-- decision enforceable at all) records which account entered it, since
-- "only the person who entered it can see it" requires knowing who that was.
--
-- All three are walled off from authenticated/anon SELECT at the COLUMN
-- level — not the whole-table fix AGENTS.md describes as blocked for
-- trip_members' existing raw-read gap (three things — dietary_tags' two
-- policies, trip_thread_reads' policy, trips_blocking_account_deletion() —
-- read trip_members directly in a way that needs rewiring first). This is
-- narrower and doesn't touch any of those three: every column that existed
-- before this migration keeps the exact SELECT grant it already had: the
-- table-wide grant is revoked and immediately re-granted column-by-column
-- for that unchanged set, so nothing already reading trip_members loses
-- access. Only the two brand-new sensitive columns (invited_email,
-- invited_by) are excluded from the re-grant — invite_token is excluded too,
-- on the same defense-in-depth reasoning: nothing needs to read it broadly,
-- since resolution goes through resolve_member_invite_token below, which
-- (as a security-definer function) reads it as its own owner regardless of
-- the caller's column grants.
--
-- Confirmed empirically against the live project before writing this: a
-- column-level REVOKE has no effect while a table-wide GRANT remains in
-- place (has_column_privilege still returned true for the revoked column) —
-- so skipping the revoke-then-regrant step and just adding a column-level
-- REVOKE alone would have silently done nothing.

alter table trip_members
  add column invite_token uuid,
  add column invited_email text,
  add column invited_by uuid references auth.users (id) on delete set null;

create unique index trip_members_invite_token_key on trip_members (invite_token);

revoke select on trip_members from authenticated, anon;
grant select (
  id, trip_id, subgroup_id, user_id, display_name, role, joined_at,
  is_dependent, person_key, avatar_color, anonymize_name
) on trip_members to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Rate limit: mirrors invite_code_attempts (0074) in shape, but tracks
-- successful send-mints, not failed guesses — every add_trip_member call
-- that supplies an email consumes one slot, so there's no separate "record
-- the outcome after the fact" step the way invite_code_attempts needs (a
-- wrong code is only known to be wrong after the lookup; a send attempt is
-- known to be happening right when it happens). Flat rolling window, no
-- lifetime-failure escalation — that defends against guessing, which
-- doesn't apply to a legitimate action being throttled purely by volume.
-- 20/hour/account: generous enough for a real multi-household trip (four
-- households plus a retry or two brushes 10), while keeping the abuse
-- ceiling (arbitrary strangers emailed from the app's real sending domain,
-- see AGENTS.md) low.
-- ---------------------------------------------------------------------------

create table member_invite_sends (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null default now(),
  sent_count int not null default 0
);

alter table member_invite_sends enable row level security;
revoke all on member_invite_sends from anon, authenticated;

-- Internal only (revoked below): called from add_trip_member, never
-- reachable directly. Returns true and consumes one slot, or returns false
-- without consuming anything.
create function public.member_invite_send_gate()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_window interval := interval '1 hour';
  v_limit int := 20;
  v_row member_invite_sends;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  insert into member_invite_sends (user_id) values (v_uid)
  on conflict (user_id) do nothing;

  select * into v_row from member_invite_sends where user_id = v_uid for update;

  if now() - v_row.window_started_at > v_window then
    update member_invite_sends
    set window_started_at = now(), sent_count = 0
    where user_id = v_uid
    returning * into v_row;
  end if;

  if v_row.sent_count >= v_limit then
    return false;
  end if;

  update member_invite_sends set sent_count = sent_count + 1 where user_id = v_uid;
  return true;
end;
$$;

revoke all on function public.member_invite_send_gate() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- add_trip_member (0042): gains an optional p_email. New parameter, so this
-- needs drop + create, not create or replace — AGENTS.md: a trailing
-- defaulted parameter still produces a second, ambiguous overload rather
-- than replacing the original.
--
-- A dependent never links an account, so an invite for one is a dead end
-- (report §5) — p_email is silently dropped rather than refused with an
-- error, so a stray value from a caller that hasn't hidden the field yet
-- (Task 2's job) still adds the person successfully, just without a token.
--
-- The rate limit is a SEPARATE reason invite_token can come back null on a
-- non-dependent row that WAS given an email: never blocks the member being
-- created (matches this codebase's try/catch-around-the-send convention,
-- see src/lib/email.ts) — the member is still added either way. The caller
-- can tell the two null-invite_token cases apart because it already knows
-- is_dependent from the form; "email supplied, not dependent, still no
-- token" only ever means throttled.
-- ---------------------------------------------------------------------------

drop function if exists public.add_trip_member(uuid, text, boolean);

create function public.add_trip_member(
  p_trip_id uuid,
  p_display_name text,
  p_is_dependent boolean default false,
  p_email text default null
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member trip_members;
  v_is_dependent boolean := coalesce(p_is_dependent, false);
  v_email text := nullif(trim(coalesce(p_email, '')), '');
  v_mint_invite boolean := false;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if coalesce(trim(p_display_name), '') = '' then
    raise exception 'name is required';
  end if;

  if v_is_dependent then
    v_email := null;
  end if;

  if v_email is not null then
    v_mint_invite := member_invite_send_gate();
  end if;

  insert into trip_members (
    trip_id, display_name, is_dependent, person_key,
    invite_token, invited_email, invited_by
  )
  values (
    p_trip_id, trim(p_display_name), v_is_dependent,
    case when v_is_dependent then null else gen_random_uuid() end,
    case when v_mint_invite then gen_random_uuid() end,
    case when v_mint_invite then v_email end,
    case when v_mint_invite then auth.uid() end
  )
  returning * into v_member;

  return v_member;
end;
$$;

grant execute on function public.add_trip_member(uuid, text, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Masked read access — same shape as can_see_real_name/trip_members_visible
-- (0090). The view below can't read invited_email/invite_token itself (no
-- column grant, see above), so these run as their own owner to read the raw
-- values internally and hand back only the masked result. Granted to
-- authenticated AND anon: a function referenced in a view's target list has
-- its EXECUTE privilege checked at executor init, before row filtering —
-- trip_members_visible is granted to anon (0090), so an anon query against
-- it can error before RLS ever gets to return zero rows unless anon also
-- has EXECUTE here, exactly why can_see_real_name itself is granted to
-- both. Each function returns null/false for anon regardless (auth.uid() is
-- null), so anon gains no actual visibility.
-- ---------------------------------------------------------------------------

create function public.member_invited_email(p_member_id uuid)
returns text
language sql
security definer
set search_path = public
stable
as $$
  select case when tm.invited_by = auth.uid() then tm.invited_email else null end
  from trip_members tm
  where tm.id = p_member_id;
$$;

grant execute on function public.member_invited_email(uuid) to authenticated, anon;

-- Whether SOME invite is pending, without revealing the token or address —
-- the "other trip members see that an invite was sent" half of the same
-- captain decision.
create function public.member_invite_pending(p_member_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select tm.invite_token is not null and tm.user_id is null
  from trip_members tm
  where tm.id = p_member_id;
$$;

grant execute on function public.member_invite_pending(uuid) to authenticated, anon;

create or replace view public.trip_members_visible
with (security_invoker = true)
as
select
  tm.id,
  tm.trip_id,
  tm.subgroup_id,
  tm.user_id,
  case
    when tm.is_dependent and tm.anonymize_name and not can_see_real_name(tm.id)
      then left(tm.display_name, 1) || '.'
    else tm.display_name
  end as display_name,
  tm.role,
  tm.is_dependent,
  tm.joined_at,
  tm.person_key,
  tm.avatar_color,
  tm.anonymize_name,
  member_invited_email(tm.id) as invited_email,
  member_invite_pending(tm.id) as invite_pending
from trip_members tm;

-- ---------------------------------------------------------------------------
-- join_trip_member_internal (0074): same signature, body only — retention
-- decision means the linking branch also discards the email/inviter once
-- the row is actually claimed, regardless of which door (share link, invite
-- code, or a future member-token join Task 2 builds) was used to get here,
-- since they all funnel through this one shared body.
--
-- Known gap, worth one line: the early "already joined" return above this
-- branch hands back the CALLER's own existing membership without touching
-- whatever OTHER unlinked row p_member_id pointed at — so a token minted
-- for a different, still-unlinked person keeps its invited_email if the
-- clicking account happened to already be a member of the trip some other
-- way. Narrow and not worth a special case for v1.
-- ---------------------------------------------------------------------------

create or replace function public.join_trip_member_internal(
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

  select * into v_member from trip_members
  where trip_id = p_trip_id and user_id = v_uid;
  if found then return v_member; end if;

  if p_member_id is not null then
    update trip_members
    set user_id = v_uid,
        avatar_color = coalesce(v_my_color, avatar_color),
        invited_email = null,
        invited_by = null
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

-- ---------------------------------------------------------------------------
-- Resolution — its own independent SQL body, not a widened
-- preview_trip_by_token (report §2: rejected first draft, conflicts with
-- the one-narrow-function-per-anon-capability-token rule preview_by_invite_code
-- already established). Modeled on preview_trip_by_token's shape (0070) —
-- deliberately duplicated rather than shared, same reasoning as
-- preview_by_invite_code staying its own function.
--
-- Unlike preview_trip_by_token, this masks a dependent's display_name via
-- can_see_real_name (0090) in the members array: preview_trip_by_token
-- predates 0090 and was never audited against it, so it still returns real
-- names raw — a pre-existing gap, out of scope here, but not one to copy
-- forward into a brand-new anon-granted surface.
-- ---------------------------------------------------------------------------

create function public.resolve_member_invite_token(p_token uuid)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'id', t.id,
    'name', t.name,
    'type', t.type,
    'kind', t.kind,
    'location', t.location,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'start_time', t.start_time,
    'date_precision', t.date_precision,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m2.id,
        'display_name', case
          when m2.is_dependent and m2.anonymize_name and not can_see_real_name(m2.id)
            then left(m2.display_name, 1) || '.'
          else m2.display_name
        end,
        'linked', m2.user_id is not null,
        'is_dependent', m2.is_dependent,
        'subgroup_name', sg.name,
        'avatar_color', m2.avatar_color
      ) order by m2.joined_at)
      from trip_members m2
      left join trip_subgroups sg on sg.id = m2.subgroup_id
      where m2.trip_id = t.id
    ), '[]'::json),
    'lists', coalesce((
      select json_agg(json_build_object(
        'id', l.id,
        'name', l.name,
        'gap_count', (
          select count(*)
          from items i
          where i.list_id = l.id
            and i.status not in ('packed', 'not_needed')
            and i.quantity_needed > coalesce((
              select sum(c.quantity_claimed)
              from item_claims c
              where c.item_id = i.id and c.kind <> 'offer'
            ), 0)
        )
      ) order by l.sort_order)
      from lists l
      where l.trip_id = t.id
        and l.owner_member_id is null
    ), '[]'::json),
    'preselect_member_id', m.id,
    'preselect_name', m.display_name,
    'already_joined', m.user_id is not null
  )
  from trip_members m
  join trips t on t.id = m.trip_id
  where m.invite_token = p_token;
$$;

grant execute on function public.resolve_member_invite_token(uuid) to anon, authenticated;
