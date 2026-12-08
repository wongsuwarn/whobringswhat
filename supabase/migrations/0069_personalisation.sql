-- Personalisation: a chosen avatar colour, an account-level preferred name,
-- and private lifetime stats.
--
-- The colour is the interesting one. Every screen renders a person as an
-- initials circle whose colour is a hash of trip_members.id (src/lib/avatar.ts)
-- — which means the same person is a *different* colour on every trip. A
-- chosen colour should follow the person, but person_key can't carry it: it's
-- null for dependents (0042, by design), null for every demo-cast row
-- (0064/0065), and one account can hold several keys (the "that's me" join
-- branch links an account to a row whose key was minted at creation). So the
-- colour lives as a plain trip_members column, kept person-level at *write*
-- time: setters fan out across the person's rows (by user_id, else
-- person_key), and the member-creating RPCs carry it forward the same way
-- they already thread display_name and person_key. Reads stay exactly as
-- cheap as before — every existing member select just gains a column.
--
-- Unchosen (null) means the UI falls back to today's hash — zero visual
-- change for anyone who never touches the picker.

-- One source of truth for the palette — the same 8 hexes as PERSON_COLORS in
-- src/lib/avatar.ts. Used by the column check and the setter RPCs.
create function public.is_person_color(p_color text)
returns boolean
language sql
immutable
as $$
  select p_color in (
    '#0e5f58', -- teal
    '#7a4e8f', -- plum
    '#4a5fa5', -- slate blue
    '#a85b32', -- rust
    '#557a46', -- moss
    '#5b7284', -- storm
    '#a8842c', -- ochre
    '#b0566b'  -- rose
  );
$$;

alter table trip_members add column avatar_color text
  check (avatar_color is null or is_person_color(avatar_color));

-- The preferred name is account-scoped by nature (its whole point is
-- prefilling the join flow for accounts that may not be on any trip yet), so
-- it gets its own tiny table rather than riding on trip_members. Dies with
-- the auth.users row — account deletion needs no extra step.
create table account_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  preferred_name text,
  updated_at timestamptz not null default now()
);

alter table account_profiles enable row level security;

create policy account_profiles_select_own on account_profiles
  for select using (user_id = auth.uid());
-- No write policies: RPC-only writes, same posture as 0027.

-- Pick a colour for a member of a trip you're on. Yourself, always; someone
-- else only while you own the trip AND they haven't joined — the per-person
-- mirror of 0014's owner-until-joined rule, and like it, self-revoking: the
-- moment they claim their name (user_id set) the owner is locked out again.
-- Dependents never join, so their colour stays with the owner — correct,
-- they can't act for themselves.
create function public.set_member_color(p_member_id uuid, p_color text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target trip_members;
  v_color text := nullif(trim(coalesce(p_color, '')), '');
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_color is not null and not is_person_color(v_color) then
    raise exception 'pick a colour from the palette';
  end if;

  select * into v_target from trip_members where id = p_member_id;
  if not found or not is_trip_member(v_target.trip_id) then
    raise exception 'not a trip member';
  end if;

  if v_target.user_id = v_uid then
    null; -- your own circle
  elsif v_target.user_id is null and exists (
    select 1 from trip_members
    where trip_id = v_target.trip_id and user_id = v_uid and role = 'owner'
  ) then
    null; -- owner, member not joined yet (includes dependents)
  else
    raise exception 'you can only pick a colour for yourself';
  end if;

  -- Fan out so the colour is person-level, not row-level.
  if v_target.user_id is not null then
    update trip_members set avatar_color = v_color
    where user_id = v_target.user_id;
  elsif v_target.person_key is not null then
    update trip_members set avatar_color = v_color
    where person_key = v_target.person_key;
  else
    update trip_members set avatar_color = v_color
    where id = v_target.id;
  end if;
end;
$$;

-- The account-page picker: colour every row this account holds. Catches the
-- demo-trip "You" rows too, which carry user_id but no person_key.
create function public.set_my_avatar_color(p_color text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_color text := nullif(trim(coalesce(p_color, '')), '');
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_color is not null and not is_person_color(v_color) then
    raise exception 'pick a colour from the palette';
  end if;

  update trip_members set avatar_color = v_color where user_id = v_uid;
end;
$$;

create function public.set_my_preferred_name(p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := nullif(trim(coalesce(p_name, '')), '');
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  insert into account_profiles (user_id, preferred_name)
  values (v_uid, v_name)
  on conflict (user_id) do update
    set preferred_name = excluded.preferred_name, updated_at = now();
end;
$$;

-- Private lifetime counts for the account page. Descriptive, never shown to
-- anyone else, and sample trips don't count (is_demo excluded) or the
-- numbers would be lies.
--
-- "Lent" mirrors the wrap-up crossings definition (ended group trip, group
-- list, durable gear, not skipped) but counts commitments only — an offer
-- nobody accepted never travelled. There is deliberately no "borrowed":
-- accept_offer records the lender's commitment and never which household
-- received it, so no honest count exists in this schema.
create function public.my_lifetime_stats()
returns table (
  trips_count int,
  events_count int,
  items_brought int,
  spares_offered int,
  lent_count int
)
language sql
security definer
set search_path = public
stable
as $$
  with mine as (
    select tm.id as member_id, t.id as trip_id, t.kind as trip_kind, t.end_date
    from trip_members tm
    join trips t on t.id = tm.trip_id
    where tm.user_id = auth.uid() and not t.is_demo
  ),
  my_claims as (
    select c.id, c.kind, c.item_id, c.trip_member_id,
           m.trip_id, m.end_date
    from item_claims c
    join mine m on m.member_id = c.trip_member_id
  )
  select
    (select count(distinct trip_id) from mine where trip_kind = 'trip')::int,
    (select count(distinct trip_id) from mine where trip_kind = 'event')::int,
    (select count(*) from my_claims where kind = 'assigned')::int,
    (select count(*) from my_claims where kind = 'offer')::int,
    (select count(*)
     from my_claims c
     join items i on i.id = c.item_id
     join lists l on l.id = i.list_id
     where c.kind = 'assigned'
       and i.is_gear
       and i.status <> 'not_needed'
       and l.subgroup_id is null
       and c.end_date < current_date
       and exists (
         select 1 from trip_members tm2
         where tm2.trip_id = c.trip_id
           and tm2.id <> c.trip_member_id
           and not tm2.is_dependent
       ))::int;
$$;

-- ---------------------------------------------------------------------------
-- Carry-forward: the member-creating RPCs thread avatar_color the same way
-- they already thread display_name and person_key. Same signatures as 0042
-- (preview: 0061), bodies only, so create or replace is safe and existing
-- grants survive.

-- create_trip_with_owner: the owner's row starts with their existing colour,
-- if they've chosen one anywhere.
create or replace function public.create_trip_with_owner(
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_display_name text,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false,
  p_kind text default 'trip',
  p_start_time time default null,
  p_postcode text default null
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip trips;
  v_uid uuid := auth.uid();
  v_kind text := case when p_kind = 'event' then 'event' else 'trip' end;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto, kind, start_time, postcode
  )
  values (
    p_name, p_type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    nullif(trim(coalesce(p_location, '')), ''),
    coalesce(p_name_is_auto, false),
    v_kind,
    p_start_time,
    upper(nullif(trim(coalesce(p_postcode, '')), ''))
  )
  returning * into v_trip;

  insert into trip_members (trip_id, user_id, display_name, role, person_key, avatar_color)
  values (
    v_trip.id, v_uid, p_display_name, 'owner', mint_or_reuse_person_key(v_uid),
    (select avatar_color from trip_members
     where user_id = v_uid and avatar_color is not null limit 1)
  );

  insert into lists (trip_id, name, kind, sort_order)
  values (
    v_trip.id,
    case when v_kind = 'event' then 'Bring' else 'Packing' end,
    'packing',
    0
  );

  return v_trip;
end;
$$;

-- join_trip_via_token: the "that's me" branch links an account to a named
-- row — the joiner's own chosen colour wins, but an owner-set colour
-- survives if the joiner never chose one. The new-member branch starts from
-- the joiner's existing colour, like create_trip_with_owner.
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
  v_member trip_members;
  v_my_color text := (
    select avatar_color from trip_members
    where user_id = v_uid and avatar_color is not null limit 1
  );
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select id into v_trip_id from trips where share_token = p_token;
  if v_trip_id is null then raise exception 'invalid invite link'; end if;

  -- Already joined: idempotent, hand back the existing membership.
  select * into v_member from trip_members
  where trip_id = v_trip_id and user_id = v_uid;
  if found then return v_member; end if;

  if p_member_id is not null then
    -- "That's me": link this account to a named member nobody owns yet.
    -- Never a dependent — they don't pack their own bag, let alone sign in.
    update trip_members
    set user_id = v_uid,
        avatar_color = coalesce(v_my_color, avatar_color)
    where id = p_member_id and trip_id = v_trip_id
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
    values (v_trip_id, v_uid, trim(p_display_name),
            mint_or_reuse_person_key(v_uid), v_my_color)
    returning * into v_member;
  end if;

  return v_member;
end;
$$;

-- clone_trip: avatar_color joins the member-copy column list — this is what
-- lets a dependent's colour (no user_id, no person_key) survive "start next
-- trip".
create or replace function public.clone_trip(
  p_trip_id uuid,
  p_name text,
  p_start_date date default null,
  p_end_date date default null,
  p_date_precision text default 'day',
  p_location text default null,
  p_name_is_auto boolean default false
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_src trips;
  v_trip trips;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name is required'; end if;

  select * into v_src from trips where id = p_trip_id;

  insert into trips (
    name, type, start_date, end_date, created_by, date_precision, location,
    name_is_auto, kind, postcode
  )
  values (
    trim(p_name), v_src.type, p_start_date, p_end_date, v_uid,
    coalesce(nullif(p_date_precision, ''), 'day'),
    coalesce(nullif(trim(coalesce(p_location, '')), ''), v_src.location),
    coalesce(p_name_is_auto, false),
    v_src.kind,
    v_src.postcode
  )
  returning * into v_trip;

  create temporary table _sg_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _sg_map (old_id, new_id)
  select id, gen_random_uuid() from trip_subgroups where trip_id = p_trip_id;

  insert into trip_subgroups (id, trip_id, name)
  select m.new_id, v_trip.id, sg.name
  from trip_subgroups sg join _sg_map m on m.old_id = sg.id
  where sg.trip_id = p_trip_id;

  create temporary table _member_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _member_map (old_id, new_id)
  select id, gen_random_uuid() from trip_members where trip_id = p_trip_id;

  insert into trip_members (id, trip_id, subgroup_id, user_id, display_name, role, is_dependent, person_key, avatar_color)
  select mm.new_id,
         v_trip.id,
         (select new_id from _sg_map where old_id = tm.subgroup_id),
         tm.user_id,
         tm.display_name,
         case when tm.user_id = v_uid then 'owner'::trip_member_role
              else 'member'::trip_member_role end,
         tm.is_dependent,
         tm.person_key,
         tm.avatar_color
  from trip_members tm join _member_map mm on mm.old_id = tm.id
  where tm.trip_id = p_trip_id;

  create temporary table _list_map (old_id uuid primary key, new_id uuid)
    on commit drop;
  insert into _list_map (old_id, new_id)
  select id, gen_random_uuid() from lists where trip_id = p_trip_id;

  insert into lists (id, trip_id, name, kind, sort_order, subgroup_id, forked_from_template_id)
  select m.new_id, v_trip.id, l.name, l.kind, l.sort_order,
         (select new_id from _sg_map where old_id = l.subgroup_id),
         l.forked_from_template_id
  from lists l join _list_map m on m.old_id = l.id
  where l.trip_id = p_trip_id;

  insert into items (
    list_id, name, category, quantity_needed, notes, status, charge_state,
    pack_last, sort_order, for_member_id, is_gear
  )
  select m.new_id, i.name, i.category, i.quantity_needed, i.notes,
         'unclaimed',
         case when i.charge_state is not null then 'needs_charge'::charge_state end,
         i.pack_last,
         i.sort_order,
         (select new_id from _member_map where old_id = i.for_member_id),
         i.is_gear
  from items i join _list_map m on m.old_id = i.list_id;

  insert into next_time_notes (trip_id, note)
  select v_trip.id, note from next_time_notes
  where trip_id = p_trip_id and done = false;

  update next_time_notes set done = true
  where trip_id = p_trip_id and done = false;

  return v_trip;
end;
$$;

-- preview_trip_by_token (0061 body): chosen colours show on the anonymous
-- join page's chips too, so what an invitee sees matches what the crew sees.
create or replace function public.preview_trip_by_token(p_token uuid)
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
        'id', m.id,
        'display_name', m.display_name,
        'linked', m.user_id is not null,
        'is_dependent', m.is_dependent,
        'subgroup_name', sg.name,
        'avatar_color', m.avatar_color
      ) order by m.joined_at)
      from trip_members m
      left join trip_subgroups sg on sg.id = m.subgroup_id
      where m.trip_id = t.id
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
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;

grant execute on function public.is_person_color(text) to authenticated;
grant execute on function public.set_member_color(uuid, text) to authenticated;
grant execute on function public.set_my_avatar_color(text) to authenticated;
grant execute on function public.set_my_preferred_name(text) to authenticated;
grant execute on function public.my_lifetime_stats() to authenticated;
