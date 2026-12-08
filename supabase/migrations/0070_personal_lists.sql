-- Personal lists — "Just me".
--
-- A real first-time user asked how to keep her own private list on a trip.
-- Her example was medication. There was no way to do it, and the new-list
-- form never even offered the choice: the scope selector was wrapped in
-- "do you have a household?", and her trip had none.
--
-- Had she found one, it still wouldn't have worked. A household of one gave
-- write isolation and ZERO read privacy: every SELECT policy on lists, items
-- and item_claims was a bare is_trip_member(), so "Medication" would have
-- shown up by name in the share digest, the JSON export, the trip-wide gap
-- count, and — worst — in preview_trip_by_token, which is granted to anon and
-- returns every list name to whoever holds the invite link.
--
-- THIS DELIBERATELY REVERSES 0027's "SELECT policies stay: trip-wide read
-- visibility is the product's intent." Trip-wide read remains the default and
-- remains right — the group has to be able to spot gaps in another
-- household's list. Personal is a new, opt-in, per-list exception, and it is
-- the only thing in the schema that is not readable trip-wide.
--
-- The governing invariant, which is what makes the audit below finite:
--
--     ANYTHING OUTBOUND OR SHARED COMPUTES FROM THE SHARED SET ONLY.
--     PERSONAL ITEMS APPEAR IN THE OWNER'S OWN VIEWS AND NOWHERE ELSE.
--
-- Outbound: preview_trip_by_token, preview_trip_debrief, published templates,
-- the share digest (which is outbound even when the owner generates it, since
-- it is plain text pasted into a group chat — filtered app-side, not here).
-- Own view: the Lists tab, Mine, the owner's export, my_lifetime_stats.
--
-- RLS is the enforcement point, so the app's own read paths self-heal:
-- getTripLists → getTripBundle runs on the user's session, and gaps, list
-- stats, the export route and Mine all read through it. But every
-- `security definer` function bypasses RLS by construction, so each one is
-- audited separately below. That audit, not the policy change, is where a
-- miss would have become a leak.

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

alter table lists
  add column owner_member_id uuid references trip_members (id) on delete cascade;

create index lists_owner_member_id_idx on lists (owner_member_id);

comment on column lists.owner_member_id is
  'Set = personal to that member: invisible to everyone else, enforced in RLS. '
  'Mutually exclusive with subgroup_id.';

-- on delete cascade, not the `set null` used by lists.subgroup_id and
-- items.for_member_id. `set null` would be a silent privacy downgrade —
-- removing a member would turn their private list into a group-visible one.
-- A personal list is that member's own data and goes with them, which is what
-- /trust already promises for deleted data.

alter table lists
  add constraint lists_scope_is_exclusive
  check (subgroup_id is null or owner_member_id is null);

-- ---------------------------------------------------------------------------
-- The read predicate. There has never been a can_read_list() in this codebase
-- — the three SELECT policies were the whole read gate. This is it.
-- ---------------------------------------------------------------------------

create function public.list_owner_visible(p_owner_member_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select p_owner_member_id is null
      or exists (
        select 1 from trip_members m
        where m.id = p_owner_member_id and m.user_id = auth.uid()
      );
$$;

grant execute on function public.list_owner_visible(uuid) to authenticated, anon;

-- ---------------------------------------------------------------------------
-- RLS: four policies, not three. trip_messages anchors threads on item_id
-- (0066), and its own justification for gating on is_trip_member — "other
-- households' lists are readable trip-wide precisely so the group can spot
-- gaps" — is exactly the premise a personal list invalidates. Posting stays
-- open (a note to yourself on your own item is useful); it's the read that
-- narrows.
-- ---------------------------------------------------------------------------

drop policy "trip members can view lists" on lists;
create policy "trip members can view lists" on lists
  for select using (
    is_trip_member(trip_id) and list_owner_visible(owner_member_id)
  );

drop policy "trip members can view items" on items;
create policy "trip members can view items" on items
  for select using (
    exists (
      select 1 from lists l
      where l.id = items.list_id
        and is_trip_member(l.trip_id)
        and list_owner_visible(l.owner_member_id)
    )
  );

-- Claims have to narrow too, or the claim rows alone reveal who is bringing
-- what on a list the viewer can't see.
drop policy "trip members can view claims" on item_claims;
create policy "trip members can view claims" on item_claims
  for select using (
    exists (
      select 1 from items i
      join lists l on l.id = i.list_id
      where i.id = item_claims.item_id
        and is_trip_member(l.trip_id)
        and list_owner_visible(l.owner_member_id)
    )
  );

drop policy "trip members can view messages" on trip_messages;
create policy "trip members can view messages" on trip_messages
  for select using (
    is_trip_member(trip_id)
    and (
      item_id is null
      or exists (
        select 1 from items i
        join lists l on l.id = i.list_id
        where i.id = trip_messages.item_id
          and list_owner_visible(l.owner_member_id)
      )
    )
  );

-- ---------------------------------------------------------------------------
-- can_write_list: the personal case is a separate branch rather than another
-- `or` inside the existing predicate, so that "the trip-owner setup allowance
-- can never reach a personal list" is visible in the shape of the function
-- instead of resting on operator precedence.
-- ---------------------------------------------------------------------------

create or replace function public.can_write_list(p_list_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select case
    when (select owner_member_id from lists where id = p_list_id) is not null
      -- Personal: the owner, and nobody else. Not the trip owner, not a
      -- household-mate. Note this returns false, never null, for a stranger.
      then exists (
        select 1
        from lists l
        join trip_members tm on tm.id = l.owner_member_id
        where l.id = p_list_id and tm.user_id = auth.uid()
      )
    else exists (
      select 1
      from lists l
      join trip_members tm
        on tm.trip_id = l.trip_id
       and tm.user_id = auth.uid()
      where l.id = p_list_id
        and (
          -- Whole-group, or your own household: unchanged.
          l.subgroup_id is null
          or l.subgroup_id = tm.subgroup_id
          -- Or you own the trip and that household has nobody in it who can
          -- act for themselves yet.
          or (
            tm.role = 'owner'
            and not subgroup_has_joined_member(l.subgroup_id)
          )
        )
    )
  end;
$$;

-- ---------------------------------------------------------------------------
-- create_list / apply_template_to_trip: the two places that carry an inline
-- copy of the write rule (they have no list to check yet).
--
-- Both take `p_personal boolean`, NEVER an owner uuid. A uuid parameter would
-- let a caller mint a list owned by someone else — invisible to its supposed
-- owner and to everyone else. The RPC resolves the caller's member row from
-- auth.uid() itself.
--
-- Adding a parameter means drop-then-create; `create or replace` would leave
-- an ambiguous overload behind (0004:53-55).
-- ---------------------------------------------------------------------------

drop function if exists public.create_list(uuid, text, text, uuid);

create function public.create_list(
  p_trip_id uuid,
  p_name text,
  p_kind text default 'custom',
  p_subgroup_id uuid default null,
  p_personal boolean default false
) returns lists
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_list lists;
  v_sort int;
  v_owner_member_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  if coalesce(p_personal, false) then
    if p_subgroup_id is not null then
      raise exception 'a list is personal or a household''s, not both';
    end if;
    select id into v_owner_member_id
    from trip_members where trip_id = p_trip_id and user_id = v_uid;
    if v_owner_member_id is null then raise exception 'not a trip member'; end if;
  end if;

  if p_subgroup_id is not null
     and not exists (
       select 1 from trip_members
       where trip_id = p_trip_id and user_id = v_uid and subgroup_id = p_subgroup_id
     )
     and not (
       exists (
         select 1 from trip_members
         where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
       )
       and not subgroup_has_joined_member(p_subgroup_id)
     )
  then
    raise exception 'not a member of that subgroup';
  end if;

  select coalesce(max(sort_order), -1) + 1 into v_sort from lists where trip_id = p_trip_id;

  insert into lists (trip_id, name, kind, sort_order, subgroup_id, owner_member_id)
  values (
    p_trip_id, p_name, coalesce(p_kind, 'custom')::list_kind, v_sort,
    p_subgroup_id, v_owner_member_id
  )
  returning * into v_list;

  return v_list;
end;
$$;

grant execute on function public.create_list(uuid, text, text, uuid, boolean) to authenticated;

drop function if exists public.apply_template_to_trip(uuid, uuid, text, uuid);

create function public.apply_template_to_trip(
  p_trip_id uuid,
  p_template_id uuid,
  p_list_name text,
  p_subgroup_id uuid default null,
  p_personal boolean default false
) returns lists
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_list lists;
  v_sort int;
  v_owner uuid;
  v_visibility text;
  v_owner_member_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  if coalesce(p_personal, false) then
    if p_subgroup_id is not null then
      raise exception 'a list is personal or a household''s, not both';
    end if;
    select id into v_owner_member_id
    from trip_members where trip_id = p_trip_id and user_id = v_uid;
    if v_owner_member_id is null then raise exception 'not a trip member'; end if;
  end if;

  if p_subgroup_id is not null
     and not exists (
       select 1 from trip_members
       where trip_id = p_trip_id and user_id = v_uid and subgroup_id = p_subgroup_id
     )
     and not (
       exists (
         select 1 from trip_members
         where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
       )
       and not subgroup_has_joined_member(p_subgroup_id)
     )
  then
    raise exception 'not a member of that subgroup';
  end if;

  select owner_user_id, visibility into v_owner, v_visibility
  from list_templates where id = p_template_id;
  if v_owner is not null and v_owner <> v_uid and v_visibility <> 'public' then
    raise exception 'template not accessible';
  end if;

  select coalesce(max(sort_order), -1) + 1 into v_sort from lists where trip_id = p_trip_id;

  insert into lists (
    trip_id, name, kind, sort_order, forked_from_template_id, subgroup_id,
    owner_member_id
  )
  values (
    p_trip_id,
    coalesce(p_list_name, (select name from list_templates where id = p_template_id)),
    'custom',
    v_sort,
    p_template_id,
    p_subgroup_id,
    v_owner_member_id
  )
  returning * into v_list;

  insert into items (
    list_id, name, category, quantity_needed, notes, pack_last, sort_order
  )
  select v_list.id, name, category, quantity_needed, notes, pack_last, sort_order
  from template_items where template_id = p_template_id
  order by sort_order, id;

  update list_templates set fork_count = fork_count + 1 where id = p_template_id;

  return v_list;
end;
$$;

grant execute on function public.apply_template_to_trip(uuid, uuid, text, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- set_list_scope — the first list-mutation RPC in this codebase. Until now a
-- list's scope was fixed at birth (there is no update_list, no rename_list),
-- but scope is exactly the thing people get wrong first: you start a list,
-- then realise it's yours alone. Reversible in both directions.
--
-- Going personal → shared exposes the list's whole history at once, so the UI
-- puts a confirm step in front of that direction.
--
-- The other direction needs a guard the write rule doesn't give us for free.
-- can_write_list() is true for every member on a whole-group list, so without
-- one, anyone could take the trip's shared packing list private and it would
-- vanish for the rest of the group. The rule: you can only make a list
-- personal while nobody else has left a mark on it — no item somebody else
-- added, no claim somebody else holds. That covers the case this exists for
-- (you just made a list and picked the wrong scope) and refuses the one it
-- doesn't (walking off with the group's list).
-- ---------------------------------------------------------------------------

create function public.set_list_scope(
  p_list_id uuid,
  p_scope text,
  p_subgroup_id uuid default null
) returns lists
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_list lists;
  v_member_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- Evaluated against the list as it stands, before the change.
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  select * into v_list from lists where id = p_list_id;
  if v_list.id is null then raise exception 'list not found'; end if;

  select id into v_member_id
  from trip_members where trip_id = v_list.trip_id and user_id = v_uid;
  if v_member_id is null then raise exception 'not a trip member'; end if;

  if p_scope = 'personal' then
    if v_list.owner_member_id is null and (
      exists (
        select 1 from items i
        where i.list_id = p_list_id
          and i.created_by is not null and i.created_by <> v_member_id
      )
      or exists (
        select 1 from item_claims c
        join items i on i.id = c.item_id
        where i.list_id = p_list_id and c.trip_member_id <> v_member_id
      )
    ) then
      raise exception 'someone else is already using this list';
    end if;

    update lists set owner_member_id = v_member_id, subgroup_id = null
    where id = p_list_id returning * into v_list;

  elsif p_scope = 'household' then
    if p_subgroup_id is null then raise exception 'a household is required'; end if;
    if not exists (
      select 1 from trip_members
      where trip_id = v_list.trip_id and user_id = v_uid and subgroup_id = p_subgroup_id
    ) then
      raise exception 'not a member of that subgroup';
    end if;
    update lists set owner_member_id = null, subgroup_id = p_subgroup_id
    where id = p_list_id returning * into v_list;

  elsif p_scope = 'everyone' then
    update lists set owner_member_id = null, subgroup_id = null
    where id = p_list_id returning * into v_list;

  else
    raise exception 'unknown scope';
  end if;

  return v_list;
end;
$$;

grant execute on function public.set_list_scope(uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- security definer audit. These bypass RLS, so each is fixed by hand.
-- The ~19 RPCs that call can_write_list() inherit the fix above and aren't
-- listed. Everything below either reads without a can_write_list gate, or
-- copies list rows, or writes on a weaker gate than can_write_list.
-- ---------------------------------------------------------------------------

-- OUTBOUND, granted to anon: the invite-link preview. It returned every list
-- name plus a gap count with no scope filter of any kind, and an invite link
-- is pasted into group chats. Body is 0069's, plus the filter.
-- (Other *households'* list names still show here. That predates this work and
-- is arguably intended — an invitee is a prospective trip member — so it is
-- deliberately left alone rather than quietly changed.)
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
        and l.owner_member_id is null
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;

-- OUTBOUND, granted to anon: the debrief card. Already asymmetric before this
-- change — the two gear counts filtered `l.subgroup_id is null` and item_count
-- filtered nothing. Body is 0056's, plus the owner filter on all three.
create or replace function public.preview_trip_debrief(p_token uuid)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'id', t.id,
    'name', t.name,
    'kind', t.kind,
    'location', t.location,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'date_precision', t.date_precision,
    'item_count', (
      select count(*) from items i
      join lists l on l.id = i.list_id
      where l.trip_id = t.id and i.status <> 'not_needed'
        and l.owner_member_id is null
    ),
    'is_group', (
      select count(*) from trip_members m
      where m.trip_id = t.id and not m.is_dependent
    ) > 1,
    'household_count', (
      select count(*) from trip_subgroups where trip_id = t.id
    ),
    'gear_total_count', (
      select count(*) from item_claims c
      join items i on i.id = c.item_id
      join lists l on l.id = i.list_id
      where l.trip_id = t.id and l.subgroup_id is null
        and l.owner_member_id is null
        and i.is_gear and i.status <> 'not_needed'
    ),
    'gear_returned_count', (
      select count(*) from item_claims c
      join items i on i.id = c.item_id
      join lists l on l.id = i.list_id
      where l.trip_id = t.id and l.subgroup_id is null
        and l.owner_member_id is null
        and i.is_gear and i.status <> 'not_needed' and c.returned_at is not null
    ),
    'nights', case
      when t.kind = 'trip' and t.date_precision = 'day'
        and t.start_date is not null and t.end_date is not null
      then nullif(greatest(t.end_date - t.start_date, 0), 0)
      else null
    end,
    'featured_note', (
      select note from next_time_notes where id = t.debrief_note_id
    )
  )
  from trips t
  where t.debrief_token = p_token
    and t.end_date is not null and t.end_date < current_date;
$$;

-- OWN VIEW, but "lent" means gear that crossed households. Gear on your own
-- personal list never crossed anything. Body is 0069's, plus one clause.
create or replace function public.my_lifetime_stats()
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
       and l.owner_member_id is null
       and c.end_date < current_date
       and exists (
         select 1 from trip_members tm2
         where tm2.trip_id = c.trip_id
           and tm2.id <> c.trip_member_id
           and not tm2.is_dependent
       ))::int;
$$;

-- COPIES LIST ROWS: clone_trip is gated on is_trip_member and copies every
-- list in the trip, RLS bypassed. Without the remap, owner_member_id would
-- silently land NULL and every personal list would turn group-visible in the
-- new trip. _member_map already exists and is already used to remap
-- items.for_member_id, so this is the same one-line idiom. Body is 0069's.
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

  insert into lists (id, trip_id, name, kind, sort_order, subgroup_id, owner_member_id, forked_from_template_id)
  select m.new_id, v_trip.id, l.name, l.kind, l.sort_order,
         (select new_id from _sg_map where old_id = l.subgroup_id),
         (select new_id from _member_map where old_id = l.owner_member_id),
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

-- WEAKER GATE THAN ITS SIBLING: save_list_as_template was gated on bare
-- is_trip_member and then copied every item on the list into a template owned
-- by the caller. That was already the loosest read of a list in the codebase;
-- with personal lists it becomes a straight exfiltration path. Raised to
-- can_write_list, matching publish_list_as_template, which got it right in
-- 0044. Body otherwise 0020's.
create or replace function public.save_list_as_template(
  p_list_id uuid,
  p_name text,
  p_description text
) returns list_templates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_template list_templates;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  insert into list_templates (name, description, owner_user_id, source_list_id)
  values (p_name, p_description, v_uid, p_list_id)
  returning * into v_template;

  insert into template_items (
    template_id, name, category, quantity_needed, notes, pack_last, sort_order
  )
  select v_template.id, name, category, quantity_needed, notes, pack_last,
         sort_order
  from items where list_id = p_list_id;

  return v_template;
end;
$$;

-- OUTBOUND: can_write_list already means only the owner reaches this, but
-- publishing puts the list on the public web. Refuse outright.
create or replace function public.publish_list_as_template(
  p_list_id uuid,
  p_name text,
  p_description text
) returns list_templates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip trips;
  v_template list_templates;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;
  if (select owner_member_id from lists where id = p_list_id) is not null then
    raise exception 'a personal list can''t be published';
  end if;

  select t.* into v_trip from trips t
    join lists l on l.trip_id = t.id where l.id = p_list_id;

  insert into list_templates (
    name, description, owner_user_id, source_list_id, visibility, published_at,
    trip_headcount, trip_nights, trip_season, trip_location, errata
  )
  values (
    p_name, p_description, v_uid, p_list_id, 'public', now(),
    (select count(*) from trip_members where trip_id = v_trip.id and not is_dependent),
    case when v_trip.start_date is not null and v_trip.end_date is not null
         then v_trip.end_date - v_trip.start_date end,
    case when v_trip.start_date is not null then
      (array['winter','winter','spring','spring','spring','summer',
             'summer','summer','autumn','autumn','autumn','winter'])[extract(month from v_trip.start_date)::int]
    end,
    v_trip.location,
    (select nullif(string_agg(note, e'\n'), '') from next_time_notes
       where trip_id = v_trip.id and done = false)
  )
  returning * into v_template;

  insert into template_items (template_id, name, category, quantity_needed, notes, pack_last, sort_order)
  select v_template.id, name, category, quantity_needed, notes, pack_last, sort_order
  from items where list_id = p_list_id;

  return v_template;
end;
$$;

-- INFERENCE CHANNEL: the dedupe scanned every item in the trip, so someone
-- else's personal list would silently suppress your gear suggestions — and
-- suggested_list_id could point at a list you can't see. Both scoped to what
-- the caller can actually read. Body otherwise 0043's.
--
-- 0087 added a relevance filter: a suggestion's category must already
-- appear on one of this trip's own (caller-visible) lists, so a picnic
-- doesn't get offered a 2-person tent just because the member brought one
-- camping once. Category matching reuses resolve_category_casing's own
-- normalization (lower(trim(...))) below. Empty-trip edge case: a trip
-- with zero categorized items yet has no vocabulary to filter against, so
-- this falls back to today's unfiltered behavior in that case only — the
-- widget is also an onboarding nudge ("here's gear you often bring, want
-- to add it?") before anyone's typed a single item, and suggesting nothing
-- at that exact moment would be a worse first impression than an
-- occasionally-irrelevant suggestion. The moment the trip has one
-- categorized item, filtering switches on.
create or replace function public.suggest_gear_for_trip(p_trip_id uuid)
returns table (
  trip_member_id uuid,
  display_name text,
  person_gear_id uuid,
  name text,
  category text,
  times_brought integer,
  suggested_list_id uuid
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_trip_categories text[];
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  select array_agg(distinct lower(trim(i.category)))
  into v_trip_categories
  from items i
  join lists l on l.id = i.list_id
  where l.trip_id = p_trip_id
    and list_owner_visible(l.owner_member_id)
    and i.category is not null
    and trim(i.category) <> '';

  return query
  select
    tm.id as trip_member_id,
    tm.display_name,
    pg.id as person_gear_id,
    pg.name,
    pg.category,
    pg.times_brought,
    coalesce(
      (select l.id from lists l
       where l.trip_id = p_trip_id and l.subgroup_id = tm.subgroup_id
         and l.owner_member_id is null
       order by l.sort_order limit 1),
      (select l.id from lists l
       where l.trip_id = p_trip_id and l.subgroup_id is null
         and l.owner_member_id is null
       order by l.sort_order limit 1)
    ) as suggested_list_id
  from trip_members tm
  join person_gear pg on pg.person_key = tm.person_key
  where tm.trip_id = p_trip_id
    and not exists (
      select 1 from items i
      join lists l on l.id = i.list_id
      where l.trip_id = p_trip_id
        and list_owner_visible(l.owner_member_id)
        and lower(trim(i.name)) = pg.name_key
    )
    and (
      v_trip_categories is null
      or lower(trim(pg.category)) = any(v_trip_categories)
    )
  order by pg.times_brought desc, pg.last_seen_at desc;
end;
$$;

-- INFERENCE CHANNEL: returns a category string mined from every item in the
-- trip. Low bandwidth, but it's still someone else's private vocabulary.
create or replace function public.resolve_category_casing(
  p_trip_id uuid,
  p_category text
) returns text
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (
      select i.category
      from items i
      join lists l on l.id = i.list_id
      where l.trip_id = p_trip_id
        and list_owner_visible(l.owner_member_id)
        and i.category is not null
        and lower(trim(i.category)) = lower(trim(nullif(trim(p_category), '')))
      group by i.category
      order by count(*) desc, i.category
      limit 1
    ),
    nullif(trim(p_category), '')
  );
$$;

-- WRITES ON SOMEONE'S BEHALF: 0036 already refuses to sort an ask onto a
-- household list, for exactly the reason that applies here — it writes a
-- claim for another person, which can_write_list only sanctions on a
-- whole-group list. A personal list is the same hole with a different name.
create or replace function public.resolve_ask(p_ask_id uuid, p_list_id uuid) returns trip_asks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_ask trip_asks;
  v_member_id uuid;
  v_bringer uuid;
  v_list_trip uuid;
  v_list_subgroup uuid;
  v_list_owner uuid;
  v_qty integer;
  v_sort integer;
  v_item_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_ask from trip_asks where id = p_ask_id;
  if v_ask.id is null then raise exception 'ask not found'; end if;
  if not is_trip_member(v_ask.trip_id) then raise exception 'not a trip member'; end if;
  if v_ask.status <> 'open' then raise exception 'ask is not open'; end if;

  select id into v_member_id from trip_members where trip_id = v_ask.trip_id and user_id = v_uid;
  if v_member_id is null then raise exception 'not a trip member'; end if;

  -- who ends up bringing it
  if v_ask.direction = 'want' then
    v_bringer := v_member_id;
  else
    v_bringer := v_ask.posted_by;
  end if;

  if v_ask.kind = 'thing' then
    select trip_id, subgroup_id, owner_member_id
      into v_list_trip, v_list_subgroup, v_list_owner
    from lists where id = p_list_id;
    if v_list_trip is null or v_list_trip <> v_ask.trip_id then
      raise exception 'list not in this trip';
    end if;
    if v_list_subgroup is not null or v_list_owner is not null then
      raise exception 'ask can only be sorted onto a whole-group list';
    end if;

    v_qty := coalesce(v_ask.quantity, 1);
    select coalesce(max(sort_order), 0) + 1 into v_sort from items where list_id = p_list_id;

    insert into items (list_id, name, quantity_needed, created_by, sort_order)
    values (p_list_id, v_ask.title, v_qty, v_member_id, v_sort)
    returning id into v_item_id;

    insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
    values (v_item_id, v_bringer, v_qty, 'assigned');

    update items set status = 'claimed' where id = v_item_id;
  end if;

  update trip_asks set
    status = 'sorted',
    resolved_by = v_member_id,
    resolved_item_id = v_item_id,
    resolved_at = now()
  where id = p_ask_id
  returning * into v_ask;

  return v_ask;
end;
$$;

-- WEAKER GATE, DELIBERATELY: 0008 lets any trip member tick a gear return
-- because "the lender confirming they got it back is as valid as the borrower
-- confirming they dropped it off". That reasoning still holds for household
-- and whole-group lists, so this keeps is_trip_member rather than being
-- raised to can_write_list — it just adds the read predicate, so a claim on a
-- list you can't see isn't writable either.
create or replace function public.set_claim_returned(
  p_claim_id uuid,
  p_returned boolean
) returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim item_claims;
  v_trip_id uuid;
  v_visible boolean;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select l.trip_id, list_owner_visible(l.owner_member_id)
    into v_trip_id, v_visible
  from item_claims c
  join items i on i.id = c.item_id
  join lists l on l.id = i.list_id
  where c.id = p_claim_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) or not coalesce(v_visible, false) then
    raise exception 'not authorized';
  end if;

  update item_claims
  set returned_at = case when p_returned then now() else null end
  where id = p_claim_id
  returning * into v_claim;

  return v_claim;
end;
$$;

-- CLAIMS ON SOMEONE ELSE'S BEHALF: can_write_list already means only the
-- owner can claim on a personal list, but p_member_id would let them pin it
-- on someone who can't see the item — a ghost row that would never show up on
-- that person's Mine tab. Refuse rather than write it. (accept_gear_suggestion
-- delegates here, so it's covered too.) Body otherwise 0027's.
create or replace function public.claim_item(
  p_item_id uuid,
  p_quantity integer,
  p_kind text default 'assigned',
  p_member_id uuid default null
) returns item_claims
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_list_owner uuid;
  v_member_id uuid;
  v_claim item_claims;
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

  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (p_item_id, v_member_id, coalesce(p_quantity, 1), coalesce(p_kind, 'assigned')::item_claim_kind)
  on conflict (item_id, trip_member_id, kind)
  do update set quantity_claimed = greatest(item_claims.quantity_claimed, excluded.quantity_claimed)
  returning * into v_claim;

  update items set status = 'claimed' where id = p_item_id and status = 'unclaimed';

  return v_claim;
end;
$$;
