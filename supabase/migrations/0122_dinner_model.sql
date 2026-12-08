-- A dinner is a trip (kind stays 'trip') with is_dinner set. Every new
-- column, table and RPC is additive. Existing signatures gain only trailing
-- parameters with defaults, and only after the previous signature is dropped
-- so Postgres does not keep both. Trips that are not dinners take the same
-- branches they take today: the edit guard returns immediately, the new
-- parameters mean "leave this alone", and no dinner broadcast is sent.

alter table trips
  add column is_dinner boolean not null default false,
  add column idea text,
  add column venue text,
  add column venue_notes text,
  add column oven_count integer,
  add column max_headcount integer,
  add constraint trips_oven_count_nonnegative check (oven_count is null or oven_count >= 0),
  add constraint trips_max_headcount_positive check (max_headcount is null or max_headcount >= 1);

alter table trip_members
  add column attendance text,
  add column extra_adults integer not null default 0,
  add column extra_kids integer not null default 0,
  add column keep_dietary_needs boolean not null default false,
  add constraint trip_members_attendance_check check (attendance is null or attendance in ('in', 'probably')),
  add constraint trip_members_extra_adults_check check (extra_adults between 0 and 30),
  add constraint trip_members_extra_kids_check check (extra_kids between 0 and 30);

alter table items
  add column course text,
  add column contains_text text,
  add column arrival_state text,
  add constraint items_course_check check (
    course is null or course in ('starter', 'main', 'side', 'dessert', 'drinks', 'essentials', 'other')
  ),
  add constraint items_arrival_state_check check (
    arrival_state is null or arrival_state in (
      'ready_to_eat', 'needs_oven', 'needs_hob', 'needs_fridge', 'needs_freezer'
    )
  ),
  add constraint items_contains_text_length check (
    contains_text is null or char_length(contains_text) <= 200
  );

alter table items drop constraint items_dietary_tags_closed_set;
alter table items add constraint items_dietary_tags_closed_set check (
  dietary_tags <@ array[
    'vegan', 'vegetarian', 'nut-free', 'dairy-free', 'gluten-free', 'halal', 'kosher'
  ]::text[]
);

create table guest_device_secrets (
  member_id uuid primary key references trip_members (id) on delete cascade,
  secret_hash text not null unique,
  created_at timestamptz not null default now()
);

alter table guest_device_secrets enable row level security;
revoke all on guest_device_secrets from public, anon, authenticated;

-- New anonymous replies only. An edit of an existing secret does not insert
-- a row. rsvp_dinner_guest counts these under the dinner's row lock.
create table dinner_guest_rsvp_attempts (
  share_token uuid not null,
  created_at timestamptz not null default now()
);
create index dinner_guest_rsvp_attempts_token_time_idx
  on dinner_guest_rsvp_attempts (share_token, created_at);
alter table dinner_guest_rsvp_attempts enable row level security;
revoke all on dinner_guest_rsvp_attempts from public, anon, authenticated;

create table dinner_roles (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips (id) on delete cascade,
  member_id uuid not null references trip_members (id) on delete cascade,
  role_kind text not null check (role_kind in ('backstop', 'custom')),
  course text,
  label text,
  created_at timestamptz not null default now(),
  constraint dinner_roles_shape check (
    (
      role_kind = 'backstop'
      and label is null
      and (course is null or course in ('starter', 'main', 'side', 'dessert', 'drinks', 'essentials', 'other'))
    )
    or (
      role_kind = 'custom'
      and course is null
      and char_length(btrim(label)) between 1 and 80
    )
  )
);

create unique index dinner_roles_backstop_key
  on dinner_roles (member_id, coalesce(course, ''))
  where role_kind = 'backstop';

create unique index dinner_roles_custom_key
  on dinner_roles (member_id, lower(label))
  where role_kind = 'custom';

create index dinner_roles_trip_id_idx on dinner_roles (trip_id);

alter table dinner_roles enable row level security;

create policy dinner_roles_select on dinner_roles
  for select to authenticated
  using (is_trip_member(trip_id));

grant select on dinner_roles to authenticated;

create table account_dietary_needs (
  user_id uuid not null references auth.users (id) on delete cascade,
  tag text not null check (char_length(btrim(tag)) between 1 and 80),
  primary key (user_id, tag)
);

alter table account_dietary_needs enable row level security;

create policy account_dietary_needs_select on account_dietary_needs
  for select to authenticated
  using (user_id = auth.uid());

grant select on account_dietary_needs to authenticated;

create or replace view public.items_visible as
select
  i.id, i.list_id, i.name, i.category, i.quantity_needed, i.notes,
  case
    when i.status = 'packed' and not is_item_claimant(i.id)
      then 'claimed'::item_status
    else i.status
  end as status,
  i.meal_id, i.created_by, i.created_at, i.charge_state, i.pack_last,
  i.sort_order, i.for_member_id, i.is_gear, i.updated_at,
  i.borrowed_from, i.borrowed_returned_at, i.to_buy, i.dietary_tags,
  i.item_photo_url, i.item_photo_path,
  i.last_changed_by, i.last_changed_at, i.last_changed_field,
  i.course, i.contains_text, i.arrival_state
from items i
where exists (
  select 1 from lists l
  where l.id = i.list_id
    and is_trip_member(l.trip_id)
    and list_owner_visible(l.owner_member_id)
);

alter view public.items_visible set (security_invoker = false);
grant select on public.items_visible to authenticated;

create or replace view public.trip_members_visible
with (security_invoker = true) as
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
  member_invite_pending(tm.id) as invite_pending,
  tm.attendance,
  tm.extra_adults,
  tm.extra_kids,
  tm.keep_dietary_needs
from trip_members tm;

grant select on public.trip_members_visible to authenticated, anon;

-- 0097 revoked table-wide SELECT on trip_members and re-granted a fixed
-- column list. This view is security_invoker, so the caller needs SELECT
-- on every column it reads. The four columns above are new; without this
-- grant, getTripMembers (`select *`) and the claim embed both fail with
-- permission denied for column attendance on every trip, dinner or not.
-- Additive only: invite_token, invited_email and invited_by stay excluded.
grant select (attendance, extra_adults, extra_kids, keep_dietary_needs)
  on trip_members to authenticated, anon;

create or replace function public.dinner_secret_hash(p_secret text)
returns text
language sql
immutable
set search_path = public, extensions
as $$
  select encode(digest(convert_to(p_secret, 'utf8'), 'sha256'), 'hex');
$$;

revoke all on function public.dinner_secret_hash(text) from public, anon, authenticated;

create or replace function public.broadcast_dinner_state(p_trip_id uuid, p_mutation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip trips;
  v_dinner jsonb;
begin
  select * into v_trip from trips where id = p_trip_id and is_dinner;
  if not found then return; end if;

  select jsonb_build_object(
    'oven_count', v_trip.oven_count,
    'max_headcount', v_trip.max_headcount,
    'start_date', v_trip.start_date,
    'start_time', v_trip.start_time,
    'venue', v_trip.venue,
    'venue_notes', v_trip.venue_notes,
    'idea', v_trip.idea,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        -- One payload for every subscriber. Mask whenever anonymize_name
        -- is set — the same initial a non-privileged viewer would see —
        -- rather than can_see_real_name, which fails open for a household.
        'display_name', case
          when m.anonymize_name then left(m.display_name, 1) || '.'
          else m.display_name
        end,
        'attendance', m.attendance,
        'extra_adults', m.extra_adults,
        'extra_kids', m.extra_kids,
        'is_dependent', m.is_dependent,
        'role', m.role
      ) order by m.joined_at)
      from trip_members m
      where m.trip_id = p_trip_id
    ), '[]'::jsonb),
    -- Needs stay off this payload. One broadcast reaches every subscriber,
    -- and a need is private to the people RLS would show it to. Clients
    -- refetch dietary_tags on receipt.
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'member_id', r.member_id,
        'member_name', case
          when m.anonymize_name then left(m.display_name, 1) || '.'
          else m.display_name
        end,
        'role_kind', r.role_kind,
        'course', r.course,
        'label', r.label
      ))
      from dinner_roles r
      join trip_members m on m.id = r.member_id
      where r.trip_id = p_trip_id
    ), '[]'::jsonb)
  ) into v_dinner;

  perform realtime.send(
    jsonb_build_object(
      'op', 'dinner_state',
      'mutation_id', p_mutation_id,
      'dinner', v_dinner
    ),
    'mutation',
    'trip:' || p_trip_id::text,
    true
  );
end;
$$;

revoke all on function public.broadcast_dinner_state(uuid, uuid) from public, anon, authenticated;

create or replace function public.dinner_party_size(p_attendance text, p_extra_adults integer, p_extra_kids integer)
returns integer
language sql
immutable
as $$
  select case
    when p_attendance = 'in' then 1 + coalesce(p_extra_adults, 0) + coalesce(p_extra_kids, 0)
    else 0
  end;
$$;

revoke all on function public.dinner_party_size(text, integer, integer) from public, anon, authenticated;

create or replace function public.dinner_confirmed_headcount(p_trip_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(dinner_party_size(attendance, extra_adults, extra_kids)), 0)::integer
  from trip_members
  where trip_id = p_trip_id and attendance = 'in';
$$;

revoke all on function public.dinner_confirmed_headcount(uuid) from public, anon, authenticated;

create or replace function public.assert_dinner_room(
  p_trip_id uuid,
  p_attendance text,
  p_extra_adults integer,
  p_extra_kids integer,
  p_replacing uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max integer;
  v_next integer;
begin
  if p_attendance is distinct from 'in' then return; end if;
  -- Lock the dinner before reading the cap so two concurrent "in" replies
  -- cannot both pass a stale headcount.
  select max_headcount into v_max from trips where id = p_trip_id for update;
  if v_max is null then return; end if;
  select coalesce(sum(dinner_party_size(attendance, extra_adults, extra_kids)), 0)
    into v_next
  from trip_members
  where trip_id = p_trip_id
    and attendance = 'in'
    and id is distinct from p_replacing;
  v_next := v_next + 1 + coalesce(p_extra_adults, 0) + coalesce(p_extra_kids, 0);
  if v_next > v_max then
    raise exception 'This dinner is full.';
  end if;
end;
$$;

revoke all on function public.assert_dinner_room(uuid, text, integer, integer, uuid) from public, anon, authenticated;

create or replace function public.create_dinner(
  p_idea text,
  p_venue text,
  p_start_date date default null,
  p_start_time time default null,
  p_max_headcount integer default null,
  p_venue_notes text default null,
  p_oven_count integer default 2,
  p_display_name text default null
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip trips;
  v_idea text := btrim(coalesce(p_idea, ''));
  v_venue text := btrim(coalesce(p_venue, ''));
  v_name text := btrim(coalesce(p_display_name, ''));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_idea = '' then raise exception 'An idea is required'; end if;
  if char_length(v_idea) > 200 then raise exception 'That idea is too long'; end if;
  if v_venue = '' then raise exception 'A venue is required'; end if;
  if char_length(v_venue) > 200 then raise exception 'That venue is too long'; end if;
  if p_oven_count is null or p_oven_count < 0 then raise exception 'Oven count needs to be zero or more'; end if;
  if p_max_headcount is not null and p_max_headcount < 1 then
    raise exception 'Headcount needs to be at least 1';
  end if;
  if v_name = '' then v_name := 'Host'; end if;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto, kind, start_time, is_dinner, idea, venue, venue_notes,
    oven_count, max_headcount
  ) values (
    v_idea, null, p_start_date, p_start_date, v_uid, 'day', v_venue,
    false, 'trip', p_start_time, true, v_idea, v_venue,
    nullif(btrim(coalesce(p_venue_notes, '')), ''),
    p_oven_count, p_max_headcount
  )
  returning * into v_trip;

  insert into trip_members (
    trip_id, user_id, display_name, role, person_key, avatar_color, attendance
  ) values (
    v_trip.id, v_uid, v_name, 'owner', mint_or_reuse_person_key(v_uid),
    (select avatar_color from trip_members where user_id = v_uid and avatar_color is not null limit 1),
    'in'
  );

  insert into lists (trip_id, name, kind, sort_order)
  values (v_trip.id, 'Dinner', 'packing', 0);

  return v_trip;
end;
$$;

grant execute on function public.create_dinner(text, text, date, time, integer, text, integer, text) to authenticated;

create or replace function public.update_dinner_details(
  p_trip_id uuid,
  p_idea text default null,
  p_venue text default null,
  p_venue_notes text default null,
  p_oven_count integer default null,
  p_max_headcount integer default null,
  p_unset_max boolean default false,
  p_start_date date default null,
  p_unset_date boolean default false,
  p_start_time time default null,
  p_unset_time boolean default false,
  p_mutation_id uuid default null
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip trips;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from trip_members
    where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'not authorized';
  end if;

  update trips set
    idea = case when p_idea is null then idea else nullif(btrim(p_idea), '') end,
    name = case when p_idea is null then name else coalesce(nullif(btrim(p_idea), ''), name) end,
    venue = case when p_venue is null then venue else nullif(btrim(p_venue), '') end,
    location = case when p_venue is null then location else coalesce(nullif(btrim(p_venue), ''), location) end,
    venue_notes = case
      when p_venue_notes is null then venue_notes
      else nullif(btrim(p_venue_notes), '')
    end,
    oven_count = coalesce(p_oven_count, oven_count),
    max_headcount = case when p_unset_max then null else coalesce(p_max_headcount, max_headcount) end,
    start_date = case when p_unset_date then null else coalesce(p_start_date, start_date) end,
    end_date = case
      when p_unset_date then null
      when p_start_date is null then end_date
      else p_start_date
    end,
    start_time = case when p_unset_time then null else coalesce(p_start_time, start_time) end
  where id = p_trip_id and is_dinner
  returning * into v_trip;

  if v_trip.id is null then raise exception 'not a dinner'; end if;
  if v_trip.oven_count < 0 then raise exception 'Oven count needs to be zero or more'; end if;
  if v_trip.max_headcount is not null and dinner_confirmed_headcount(p_trip_id) > v_trip.max_headcount then
    raise exception 'This dinner is full.';
  end if;

  perform broadcast_dinner_state(p_trip_id, p_mutation_id);
  return v_trip;
end;
$$;

grant execute on function public.update_dinner_details(uuid, text, text, text, integer, integer, boolean, date, boolean, time, boolean, uuid) to authenticated;

create or replace function public.set_member_attendance(
  p_member_id uuid,
  p_attendance text,
  p_extra_adults integer,
  p_extra_kids integer,
  p_mutation_id uuid default null
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member trip_members;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_attendance not in ('in', 'probably') then raise exception 'Say whether you are in'; end if;
  if p_extra_adults < 0 or p_extra_adults > 30 or p_extra_kids < 0 or p_extra_kids > 30 then
    raise exception 'That party is too large';
  end if;

  select * into v_member from trip_members where id = p_member_id and user_id = v_uid;
  if v_member.id is null then raise exception 'not authorized'; end if;
  if not exists (select 1 from trips where id = v_member.trip_id and is_dinner) then
    raise exception 'not a dinner';
  end if;

  perform assert_dinner_room(v_member.trip_id, p_attendance, p_extra_adults, p_extra_kids, p_member_id);

  update trip_members set
    attendance = p_attendance,
    extra_adults = p_extra_adults,
    extra_kids = p_extra_kids
  where id = p_member_id
  returning * into v_member;

  perform broadcast_dinner_state(v_member.trip_id, p_mutation_id);
  return v_member;
end;
$$;

grant execute on function public.set_member_attendance(uuid, text, integer, integer, uuid) to authenticated;

create or replace function public.rsvp_dinner_guest(
  p_share_token uuid,
  p_name text,
  p_attendance text,
  p_extra_adults integer,
  p_extra_kids integer,
  p_needs text[],
  p_secret text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_trip trips;
  v_hash text;
  v_member trip_members;
  v_need text;
  v_count integer := 0;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then
    raise exception 'That link is not valid';
  end if;
  if p_attendance not in ('in', 'probably') then raise exception 'Say whether you are in'; end if;
  if p_extra_adults < 0 or p_extra_adults > 30 or p_extra_kids < 0 or p_extra_kids > 30 then
    raise exception 'That party is too large';
  end if;
  if p_name is null or char_length(btrim(p_name)) < 1 or char_length(btrim(p_name)) > 80 then
    raise exception 'A name needs to be 80 characters or fewer';
  end if;
  if p_needs is not null and cardinality(p_needs) > 12 then
    raise exception 'That is too many needs';
  end if;

  -- Lock before the headcount check and the 100-guest cap. A "probably"
  -- reply returns from assert_dinner_room before that function locks.
  select * into v_trip from trips where share_token = p_share_token and is_dinner for update;
  if v_trip.id is null then raise exception 'not a dinner'; end if;

  v_hash := dinner_secret_hash(p_secret);
  select m.* into v_member
  from guest_device_secrets s
  join trip_members m on m.id = s.member_id
  where s.secret_hash = v_hash;

  if v_member.id is not null and v_member.trip_id is distinct from v_trip.id then
    raise exception 'not authorized';
  end if;
  if v_member.user_id is not null then
    raise exception 'This reply is already on an account';
  end if;

  if v_member.id is null then
    -- Spend the budget before the cap, and drop this dinner's expired rows
    -- first so the count is the live window. A full (or 100-reply) refusal
    -- returns the message instead of raising, so this insert commits.
    delete from dinner_guest_rsvp_attempts
    where share_token = v_trip.share_token
      and created_at <= now() - interval '1 hour';
    if (select count(*) from dinner_guest_rsvp_attempts
        where share_token = v_trip.share_token) >= 20 then
      raise exception 'Too many new replies just now. Try again in a little while.';
    end if;
    insert into dinner_guest_rsvp_attempts (share_token) values (v_trip.share_token);
    begin
      perform assert_dinner_room(
        v_trip.id, p_attendance, p_extra_adults, p_extra_kids, null
      );
    exception
      when raise_exception then
        if sqlerrm = 'This dinner is full.' then
          return jsonb_build_object('error', 'This dinner is full.');
        end if;
        raise;
    end;
    if (
      select count(*) from guest_device_secrets s
      join trip_members m on m.id = s.member_id
      where m.trip_id = v_trip.id
    ) >= 100 then
      return jsonb_build_object('error', 'This dinner has too many guest replies');
    end if;
    insert into trip_members (trip_id, display_name, role, attendance, extra_adults, extra_kids)
    values (v_trip.id, btrim(p_name), 'member', p_attendance, p_extra_adults, p_extra_kids)
    returning * into v_member;
    insert into guest_device_secrets (member_id, secret_hash) values (v_member.id, v_hash);
  else
    perform assert_dinner_room(
      v_trip.id, p_attendance, p_extra_adults, p_extra_kids, v_member.id
    );
    update trip_members set
      display_name = btrim(p_name),
      attendance = p_attendance,
      extra_adults = p_extra_adults,
      extra_kids = p_extra_kids
    where id = v_member.id
    returning * into v_member;
    delete from dietary_tags where trip_member_id = v_member.id;
  end if;

  if p_needs is not null then
    foreach v_need in array p_needs loop
      if v_need is null or char_length(btrim(v_need)) < 1 or char_length(btrim(v_need)) > 80 then
        raise exception 'A need needs to be 80 characters or fewer';
      end if;
      v_count := v_count + 1;
      insert into dietary_tags (trip_member_id, tag) values (v_member.id, btrim(v_need));
    end loop;
  end if;

  perform broadcast_dinner_state(v_trip.id, null);
  return jsonb_build_object(
    'member_id', v_member.id,
    'trip_id', v_trip.id,
    'share_token', v_trip.share_token
  );
end;
$$;

grant execute on function public.rsvp_dinner_guest(uuid, text, text, integer, integer, text[], text) to anon, authenticated;

create or replace function public.delete_guest_rsvp(p_secret text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_member trip_members;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then
    raise exception 'That link is not valid';
  end if;
  select m.* into v_member
  from guest_device_secrets s
  join trip_members m on m.id = s.member_id
  where s.secret_hash = dinner_secret_hash(p_secret);
  if v_member.id is null then raise exception 'That link is not valid'; end if;
  if v_member.user_id is not null then raise exception 'not authorized'; end if;
  delete from trip_members where id = v_member.id;
  perform broadcast_dinner_state(v_member.trip_id, null);
end;
$$;

grant execute on function public.delete_guest_rsvp(text) to anon, authenticated;

create or replace function public.resolve_guest_secret(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_member trip_members;
  v_trip trips;
begin
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then
    return null;
  end if;
  select m.* into v_member
  from guest_device_secrets s
  join trip_members m on m.id = s.member_id
  where s.secret_hash = dinner_secret_hash(p_secret);
  if v_member.id is null then return null; end if;
  select * into v_trip from trips where id = v_member.trip_id;
  return jsonb_build_object(
    'member_id', v_member.id,
    'trip_id', v_trip.id,
    'share_token', v_trip.share_token,
    'dinner_name', v_trip.name,
    'display_name', v_member.display_name,
    'attendance', v_member.attendance,
    'extra_adults', v_member.extra_adults,
    'extra_kids', v_member.extra_kids,
    'linked', v_member.user_id is not null,
    'needs', coalesce((
      select jsonb_agg(tag order by tag) from dietary_tags where trip_member_id = v_member.id
    ), '[]'::jsonb)
  );
end;
$$;

grant execute on function public.resolve_guest_secret(text) to anon, authenticated;

create or replace function public.dinner_public_facts(p_share_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip trips;
begin
  select * into v_trip from trips where share_token = p_share_token and is_dinner;
  if v_trip.id is null then return null; end if;
  return jsonb_build_object(
    'trip_id', v_trip.id,
    'name', v_trip.name,
    'idea', v_trip.idea,
    'venue', v_trip.venue,
    'start_date', v_trip.start_date,
    'max_headcount', v_trip.max_headcount,
    'confirmed', dinner_confirmed_headcount(v_trip.id),
    'probable', (
      select coalesce(sum(
        case when attendance = 'probably'
          then 1 + extra_adults + extra_kids else 0 end
      ), 0)::integer
      from trip_members
      where trip_id = v_trip.id and not is_dependent
    )
  );
end;
$$;

grant execute on function public.dinner_public_facts(uuid) to anon, authenticated;

-- Explicit only. The caller passes the dinner's share token, and the guest
-- row must belong to that dinner. Nothing in a page render calls this.
create or replace function public.adopt_guest_rsvp(p_secret text, p_share_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_guest trip_members;
  v_mine trip_members;
  v_trip trips;
  v_tag text;
  v_tags text[];
  v_attendance text;
  v_adults integer;
  v_kids integer;
  v_updated integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_secret is null or char_length(p_secret) < 32 or char_length(p_secret) > 128 then
    raise exception 'That link is not valid';
  end if;

  select m.* into v_guest
  from guest_device_secrets s
  join trip_members m on m.id = s.member_id
  where s.secret_hash = dinner_secret_hash(p_secret);
  if v_guest.id is null then raise exception 'That link is not valid'; end if;

  -- Hold the guest row across the merge so two accounts cannot both copy it.
  select * into v_guest from trip_members where id = v_guest.id for update;
  if v_guest.id is null then raise exception 'That link is not valid'; end if;

  select * into v_trip from trips where id = v_guest.trip_id;
  if v_trip.share_token is distinct from p_share_token or coalesce(v_trip.is_dinner, false) = false then
    raise exception 'not authorized';
  end if;

  if v_guest.user_id is not null and v_guest.user_id is distinct from v_uid then
    raise exception 'not authorized';
  end if;

  if v_guest.user_id = v_uid then
    delete from guest_device_secrets where member_id = v_guest.id;
    return v_guest.id;
  end if;

  select * into v_mine from trip_members
  where trip_id = v_guest.trip_id and user_id = v_uid;

  if v_mine.id is null then
    update trip_members set user_id = v_uid
    where id = v_guest.id and user_id is null;
    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
      raise exception 'not authorized';
    end if;
    delete from guest_device_secrets where member_id = v_guest.id;
    perform broadcast_dinner_state(v_guest.trip_id, null);
    return v_guest.id;
  end if;

  -- Snapshot, then delete. The copy onto the account runs only after that
  -- delete changed exactly one row, so a concurrent merge cannot also land.
  v_attendance := v_guest.attendance;
  v_adults := v_guest.extra_adults;
  v_kids := v_guest.extra_kids;
  select coalesce(array_agg(tag order by tag), '{}') into v_tags
  from dietary_tags where trip_member_id = v_guest.id;

  delete from trip_members
  where id = v_guest.id and id is distinct from v_mine.id and user_id is null;
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'not authorized';
  end if;

  update trip_members set
    attendance = v_attendance,
    extra_adults = v_adults,
    extra_kids = v_kids
  where id = v_mine.id;

  delete from dietary_tags where trip_member_id = v_mine.id;
  if v_tags is not null then
    foreach v_tag in array v_tags loop
      insert into dietary_tags (trip_member_id, tag) values (v_mine.id, v_tag);
    end loop;
  end if;

  perform broadcast_dinner_state(v_mine.trip_id, null);
  return v_mine.id;
end;
$$;

grant execute on function public.adopt_guest_rsvp(text, uuid) to authenticated;

create or replace function public.take_dinner_role(
  p_trip_id uuid,
  p_role_kind text,
  p_course text default null,
  p_label text default null,
  p_mutation_id uuid default null
) returns dinner_roles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member uuid;
  v_role dinner_roles;
  v_course text := nullif(btrim(coalesce(p_course, '')), '');
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from trips where id = p_trip_id and is_dinner) then
    raise exception 'not a dinner';
  end if;
  select id into v_member from trip_members where trip_id = p_trip_id and user_id = v_uid;
  if v_member is null then raise exception 'not authorized'; end if;
  if p_role_kind = 'backstop' then
    v_label := null;
  elsif p_role_kind = 'custom' then
    v_course := null;
    if v_label is null or char_length(v_label) > 80 then raise exception 'Name that role'; end if;
  else
    raise exception 'Unknown role';
  end if;

  insert into dinner_roles (trip_id, member_id, role_kind, course, label)
  values (p_trip_id, v_member, p_role_kind, v_course, v_label)
  on conflict do nothing
  returning * into v_role;

  if v_role.id is null then
    select * into v_role from dinner_roles
    where member_id = v_member and role_kind = p_role_kind
      and coalesce(course, '') = coalesce(v_course, '')
      and (p_role_kind = 'backstop' or lower(label) = lower(v_label));
  end if;

  perform broadcast_dinner_state(p_trip_id, p_mutation_id);
  return v_role;
end;
$$;

grant execute on function public.take_dinner_role(uuid, text, text, text, uuid) to authenticated;

create or replace function public.drop_dinner_role(p_role_id uuid, p_mutation_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  delete from dinner_roles r
  using trip_members m
  where r.id = p_role_id and r.member_id = m.id and m.user_id = v_uid
  returning r.trip_id into v_trip;
  if v_trip is null then raise exception 'not authorized'; end if;
  perform broadcast_dinner_state(v_trip, p_mutation_id);
end;
$$;

grant execute on function public.drop_dinner_role(uuid, uuid) to authenticated;

create or replace function public.set_keep_dietary_needs(p_member_id uuid, p_keep boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip from trip_members
  where id = p_member_id and user_id = v_uid;
  if v_trip is null then raise exception 'not authorized'; end if;
  if not exists (select 1 from trips where id = v_trip and is_dinner) then
    raise exception 'not a dinner';
  end if;

  update trip_members set keep_dietary_needs = p_keep where id = p_member_id;
  delete from account_dietary_needs where user_id = v_uid;
  if p_keep then
    insert into account_dietary_needs (user_id, tag)
    select v_uid, btrim(tag) from dietary_tags
    where trip_member_id = p_member_id and char_length(btrim(tag)) between 1 and 80;
  end if;
end;
$$;

grant execute on function public.set_keep_dietary_needs(uuid, boolean) to authenticated;

create or replace function public.copy_saved_dietary_needs(p_member_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_added integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from trip_members m
    join trips t on t.id = m.trip_id
    where m.id = p_member_id and m.user_id = v_uid and t.is_dinner
  ) then
    raise exception 'not authorized';
  end if;

  insert into dietary_tags (trip_member_id, tag)
  select p_member_id, n.tag from account_dietary_needs n
  where n.user_id = v_uid
    and not exists (
      select 1 from dietary_tags d where d.trip_member_id = p_member_id and d.tag = n.tag
    );
  get diagnostics v_added = row_count;
  perform broadcast_dinner_state(
    (select trip_id from trip_members where id = p_member_id), null
  );
  return v_added;
end;
$$;

grant execute on function public.copy_saved_dietary_needs(uuid) to authenticated;

-- Person-level needs. Camping stays "any member may add or delete". A dinner
-- lets you add only your own, and delete only your own or, for the host, anyone's.
create or replace function public.add_dietary_tag(p_trip_member_id uuid, p_tag text)
returns dietary_tags
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_dinner boolean;
  v_tag dietary_tags;
  v_text text := btrim(coalesce(p_tag, ''));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select tm.trip_id, t.is_dinner into v_trip_id, v_dinner
  from trip_members tm join trips t on t.id = tm.trip_id
  where tm.id = p_trip_member_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;

  if coalesce(v_dinner, false) then
    if char_length(v_text) < 1 or char_length(v_text) > 80 then
      raise exception 'A need needs to be 80 characters or fewer';
    end if;
    if not exists (
      select 1 from trip_members where id = p_trip_member_id and user_id = v_uid
    ) then
      raise exception 'not authorized';
    end if;
    insert into dietary_tags (trip_member_id, tag) values (p_trip_member_id, v_text) returning * into v_tag;
  else
    insert into dietary_tags (trip_member_id, tag) values (p_trip_member_id, p_tag) returning * into v_tag;
  end if;
  if coalesce(v_dinner, false) then perform broadcast_dinner_state(v_trip_id, null); end if;
  return v_tag;
end;
$$;

create or replace function public.delete_dietary_tag(p_tag_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_owner uuid;
  v_dinner boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select tm.trip_id, tm.user_id, t.is_dinner into v_trip_id, v_owner, v_dinner
  from dietary_tags dt
  join trip_members tm on tm.id = dt.trip_member_id
  join trips t on t.id = tm.trip_id
  where dt.id = p_tag_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then raise exception 'not authorized'; end if;

  if coalesce(v_dinner, false) then
    if v_owner is distinct from v_uid and not exists (
      select 1 from trip_members
      where trip_id = v_trip_id and user_id = v_uid and role = 'owner'
    ) then
      raise exception 'not authorized';
    end if;
  end if;

  delete from dietary_tags where id = p_tag_id;
  if coalesce(v_dinner, false) then perform broadcast_dinner_state(v_trip_id, null); end if;
end;
$$;

drop function if exists public.add_item_to_list(uuid, text, text, integer, text, boolean);

create function public.add_item_to_list(
  p_list_id uuid,
  p_name text,
  p_category text,
  p_quantity_needed integer,
  p_notes text,
  p_unset_quantity boolean default false,
  p_course text default null,
  p_contains_text text default null,
  p_arrival_state text default null,
  p_dietary_tags text[] default null,
  p_mutation_id uuid default null
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
  v_trip_id uuid;
  v_dinner boolean;
  v_uid uuid := auth.uid();
  v_member_id uuid;
  v_sort integer;
  v_name text := p_name;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  select l.trip_id, t.is_dinner into v_trip_id, v_dinner
  from lists l join trips t on t.id = l.trip_id
  where l.id = p_list_id;
  select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
  select coalesce(max(sort_order), 0) + 1 into v_sort from items where list_id = p_list_id;

  if coalesce(v_dinner, false) then
    v_name := btrim(coalesce(p_name, ''));
    if char_length(v_name) < 1 or char_length(v_name) > 200 then
      raise exception 'That name is too long';
    end if;
    if not p_unset_quantity and p_quantity_needed is not null
       and (p_quantity_needed < 1 or p_quantity_needed > 999) then
      raise exception 'Portions need to be between 1 and 999';
    end if;
    if p_contains_text is not null and char_length(p_contains_text) > 200 then
      raise exception 'That contains note is too long';
    end if;
  end if;

  insert into items (
    list_id, name, category, quantity_needed, notes, created_by, sort_order,
    course, contains_text, arrival_state, dietary_tags
  )
  values (
    p_list_id,
    v_name,
    resolve_category_casing(v_trip_id, p_category),
    case when p_unset_quantity then null else coalesce(p_quantity_needed, 1) end,
    nullif(p_notes, ''),
    v_member_id,
    v_sort,
    nullif(btrim(coalesce(p_course, '')), ''),
    nullif(btrim(coalesce(p_contains_text, '')), ''),
    nullif(btrim(coalesce(p_arrival_state, '')), ''),
    coalesce(p_dietary_tags, '{}')
  )
  returning * into v_item;

  if coalesce(v_dinner, false) then
    perform realtime.send(
      jsonb_build_object(
        'op', 'add_item',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item)
      ),
      'mutation',
      'trip:' || v_trip_id::text,
      true
    );
  end if;

  return v_item;
end;
$$;

grant execute on function public.add_item_to_list(uuid, text, text, integer, text, boolean, text, text, text, text[], uuid) to authenticated;

drop function if exists public.update_item(uuid, text, text, integer, text, text, uuid, boolean);

create function public.update_item(
  p_item_id uuid,
  p_name text,
  p_category text,
  p_quantity_needed integer,
  p_notes text,
  p_borrowed_from text default null,
  p_mutation_id uuid default null,
  p_unset_quantity boolean default false,
  p_course text default null,
  p_contains_text text default null,
  p_arrival_state text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old items;
  v_item items;
  v_trip_id uuid;
  v_dinner boolean;
  v_topic text;
  v_actor uuid;
  v_field text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select l.trip_id, t.is_dinner into v_trip_id, v_dinner
  from items i join lists l on l.id = i.list_id join trips t on t.id = l.trip_id
  where i.id = p_item_id;

  select * into v_old from items where id = p_item_id;

  if coalesce(v_dinner, false) then
    if p_name is not null and (char_length(btrim(p_name)) < 1 or char_length(btrim(p_name)) > 200) then
      raise exception 'That name is too long';
    end if;
    if not p_unset_quantity and p_quantity_needed is not null
       and (p_quantity_needed < 1 or p_quantity_needed > 999) then
      raise exception 'Portions need to be between 1 and 999';
    end if;
    if p_contains_text is not null and char_length(p_contains_text) > 200 then
      raise exception 'That contains note is too long';
    end if;
  end if;

  update items set
    name = case
      when coalesce(v_dinner, false) then coalesce(nullif(btrim(p_name), ''), name)
      else coalesce(p_name, name)
    end,
    category = resolve_category_casing(v_trip_id, p_category),
    quantity_needed = case
      when p_unset_quantity then null
      else coalesce(p_quantity_needed, quantity_needed)
    end,
    notes = nullif(p_notes, ''),
    borrowed_from = case
      when p_borrowed_from is null then borrowed_from
      else nullif(p_borrowed_from, '')
    end,
    course = case when p_course is null then course else nullif(btrim(p_course), '') end,
    contains_text = case
      when p_contains_text is null then contains_text
      else nullif(btrim(p_contains_text), '')
    end,
    arrival_state = case
      when p_arrival_state is null then arrival_state
      else nullif(btrim(p_arrival_state), '')
    end
  where id = p_item_id
  returning * into v_item;

  v_field := case
    when v_item.name is distinct from v_old.name then 'name'
    when v_item.category is distinct from v_old.category then 'category'
    when v_item.quantity_needed is distinct from v_old.quantity_needed then 'quantity'
    when v_item.notes is distinct from v_old.notes then 'notes'
    else null
  end;

  if v_field is not null then
    v_actor := (
      select id from trip_members where trip_id = v_trip_id and user_id = auth.uid()
    );
    update items
    set last_changed_by = v_actor, last_changed_at = now(), last_changed_field = v_field
    where id = p_item_id
    returning * into v_item;
  end if;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'update_item',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item)
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object('item', to_jsonb(v_item));
end;
$$;

grant execute on function public.update_item(uuid, text, text, integer, text, text, uuid, boolean, text, text, text) to authenticated;

create or replace function public.adjust_item_quantity_needed(
  p_item_id uuid,
  p_delta integer,
  p_mutation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old items;
  v_item items;
  v_topic text;
  v_trip_id uuid;
  v_dinner boolean;
  v_actor uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select * into v_old from items where id = p_item_id;

  select l.trip_id, t.is_dinner into v_trip_id, v_dinner
  from items i join lists l on l.id = i.list_id join trips t on t.id = l.trip_id
  where i.id = p_item_id;

  update items
  set quantity_needed = greatest(
    (
      select coalesce(greatest(1, sum(quantity_claimed) filter (where kind <> 'offer')), 1)
      from item_claims
      where item_id = p_item_id
    ),
    coalesce(quantity_needed, 1) + p_delta
  )
  where id = p_item_id
  returning * into v_item;

  if v_item.id is null then raise exception 'item not found'; end if;
  if coalesce(v_dinner, false) and v_item.quantity_needed > 999 then
    raise exception 'Portions need to be between 1 and 999';
  end if;

  if v_item.quantity_needed is distinct from v_old.quantity_needed then
    v_actor := (
      select id from trip_members where trip_id = v_trip_id and user_id = auth.uid()
    );
    update items
    set last_changed_by = v_actor, last_changed_at = now(), last_changed_field = 'quantity'
    where id = p_item_id
    returning * into v_item;
  end if;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'adjust_item_quantity_needed',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item)
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object('item', to_jsonb(v_item));
end;
$$;

create or replace function public.set_claim_quantity(
  p_claim_id uuid,
  p_quantity integer
) returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim item_claims;
  v_list_id uuid;
  v_item items;
  v_dinner boolean;
  v_trip_id uuid;
  v_member_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'quantity must be at least 1';
  end if;

  select c.trip_member_id, i.list_id, t.is_dinner, t.id
    into v_member_id, v_list_id, v_dinner, v_trip_id
  from item_claims c
  join items i on i.id = c.item_id
  join lists l on l.id = i.list_id
  join trips t on t.id = l.trip_id
  where c.id = p_claim_id;
  if v_list_id is null or not can_write_list(v_list_id) then
    raise exception 'not authorized';
  end if;
  -- On a dinner the promise is the member's own. A list writer, including
  -- the host, cannot change someone else's portions. Camping is unchanged.
  if coalesce(v_dinner, false) then
    if not exists (
      select 1 from trip_members
      where id = v_member_id and user_id = auth.uid()
    ) then
      raise exception 'not authorized';
    end if;
    if p_quantity > 999 then
      raise exception 'Portions need to be between 1 and 999';
    end if;
  end if;

  update item_claims set quantity_claimed = p_quantity
  where id = p_claim_id
  returning * into v_claim;

  if coalesce(v_dinner, false) then
    select * into v_item from items where id = v_claim.item_id;
    perform realtime.send(
      jsonb_build_object(
        'op', 'set_claim_quantity',
        'mutation_id', null,
        'item', mask_item_status_for_broadcast(v_item),
        'claim', to_jsonb(v_claim)
      ),
      'mutation',
      'trip:' || v_trip_id::text,
      true
    );
  end if;

  return v_claim;
end;
$$;

-- Same signature as 0081. On a dinner the claim's member must be the
-- caller, so claim_item(p_member_id) cannot promise in someone else's
-- name. The host gets no exception. Camping still assigns to others.
create or replace function public.claim_item(
  p_item_id uuid,
  p_quantity integer,
  p_kind text default 'assigned'::text,
  p_member_id uuid default null::uuid,
  p_mutation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_list_owner uuid;
  v_member_id uuid;
  v_claim item_claims;
  v_item items;
  v_topic text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  select l.trip_id, l.owner_member_id into v_trip_id, v_list_owner
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;

  if p_member_id is not null then
    if not exists (
      select 1 from trip_members where id = p_member_id and trip_id = v_trip_id
    ) then
      raise exception 'not a member of this trip';
    end if;
    if v_list_owner is not null and p_member_id <> v_list_owner then
      raise exception 'nobody else can be put on a personal list';
    end if;
    v_member_id := p_member_id;
  else
    select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
  end if;

  if exists (select 1 from trips where id = v_trip_id and is_dinner) then
    if not exists (
      select 1 from trip_members
      where id = v_member_id and trip_id = v_trip_id and user_id = v_uid
    ) then
      raise exception 'not authorized';
    end if;
  end if;

  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (p_item_id, v_member_id, coalesce(p_quantity, 1), coalesce(p_kind, 'assigned')::item_claim_kind)
  on conflict (item_id, trip_member_id, kind)
  do update set quantity_claimed = greatest(item_claims.quantity_claimed, excluded.quantity_claimed)
  returning * into v_claim;

  update items set status = 'claimed' where id = p_item_id and status = 'unclaimed';

  select * into v_item from items where id = p_item_id;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'claim_item',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item),
        'claim', to_jsonb(v_claim)
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', to_jsonb(v_claim)
  );
end;
$$;

-- Dinner contributions: content is the creator's, or the trip owner's when
-- created_by is null. Another person's claim does not edit the dish. The
-- host can delete anything. Packed and un-packing require the caller's own
-- assigned claim. Other status-only writes (taking a dish on) are left
-- alone. Not a dinner: the guard does nothing, and can_write_list stays
-- the rule.
create or replace function public.items_dinner_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dinner boolean;
  v_trip uuid;
  v_member_id uuid;
  v_role text;
  v_owner boolean;
  v_content boolean;
begin
  select t.is_dinner, t.id into v_dinner, v_trip
  from lists l join trips t on t.id = l.trip_id
  where l.id = old.list_id;
  if coalesce(v_dinner, false) = false then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  v_content := tg_op = 'DELETE' or (
    new.name is distinct from old.name
    or new.category is distinct from old.category
    or new.quantity_needed is distinct from old.quantity_needed
    or new.notes is distinct from old.notes
    or new.course is distinct from old.course
    or new.contains_text is distinct from old.contains_text
    or new.arrival_state is distinct from old.arrival_state
    or new.dietary_tags is distinct from old.dietary_tags
    or new.to_buy is distinct from old.to_buy
    or new.pack_last is distinct from old.pack_last
    or new.charge_state is distinct from old.charge_state
    or new.is_gear is distinct from old.is_gear
    or new.for_member_id is distinct from old.for_member_id
    or new.borrowed_from is distinct from old.borrowed_from
    or new.borrowed_returned_at is distinct from old.borrowed_returned_at
    or new.item_photo_url is distinct from old.item_photo_url
    or new.item_photo_path is distinct from old.item_photo_path
    or new.meal_id is distinct from old.meal_id
    or new.last_changed_by is distinct from old.last_changed_by
    or new.last_changed_at is distinct from old.last_changed_at
    or new.last_changed_field is distinct from old.last_changed_field
  );
  select id, role into v_member_id, v_role from trip_members
  where trip_id = v_trip and user_id = auth.uid();
  v_owner := v_role = 'owner';

  -- Packed and un-packing belong to whoever holds the assigned claim.
  -- A status-only write is otherwise left alone (taking a dish on).
  if tg_op = 'UPDATE'
     and new.status is distinct from old.status
     and (new.status = 'packed' or old.status = 'packed')
     and not exists (
       select 1 from item_claims c
       where c.item_id = old.id
         and c.kind = 'assigned'
         and c.trip_member_id = v_member_id
     ) then
    raise exception 'not authorized';
  end if;

  if not v_content then return new; end if;

  -- The dish's content belongs to its creator. A claim is not an edit.
  -- created_by null is legacy: only the trip owner may edit it. The host
  -- can delete any dish and cannot edit one they did not create.
  if old.created_by is not null and old.created_by = v_member_id then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if old.created_by is null and v_owner then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' and v_owner then return old; end if;

  raise exception 'not authorized';
end;
$$;

revoke all on function public.items_dinner_edit_guard() from public, anon, authenticated;

create trigger items_dinner_edit_guard
  before update or delete on items
  for each row execute function items_dinner_edit_guard();
