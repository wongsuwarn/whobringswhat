-- Shareable trip debrief — roadmap item #3.
--
-- A wrap-up recap card ("Lake District, 3 nights. 87 items, 3 households,
-- everything returned.") meant to travel further than an invite link — into
-- a group chat, or reposted to a friend's Instagram Story. It gets its OWN
-- capability token rather than reusing share_token: a debrief posted that
-- publicly must never double as a way to join the trip, same reasoning as
-- why rotate_share_token exists ("resetting the link locks out everyone who
-- holds the old one, which is exactly the point").

alter table trips
  add column debrief_token uuid not null default gen_random_uuid(),
  add column debrief_note_id uuid references next_time_notes (id) on delete set null;

create unique index trips_debrief_token_key on trips (debrief_token);

-- Owner-only, byte-for-byte the shape of rotate_share_token (0027).
create function public.rotate_debrief_token(p_trip_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_token uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not exists (
    select 1 from trip_members
    where trip_id = p_trip_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'only the trip owner can reset the debrief link';
  end if;

  update trips set debrief_token = gen_random_uuid()
  where id = p_trip_id
  returning debrief_token into v_token;

  return v_token;
end;
$$;

grant execute on function public.rotate_debrief_token(uuid) to authenticated;

-- A next-time note ("bring a mallet") is free text jotted mid-trip that could
-- just as easily be something private ("don't invite Dave again") — nothing
-- goes on the publicly-shareable card unless a trip member explicitly
-- features it here. Any member, not just the owner: celebrating a good tip
-- together fits the same bar as adding the note in the first place
-- (add_next_time_note, 0008).
create function public.set_debrief_note(p_trip_id uuid, p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;
  if p_note_id is not null and not exists (
    select 1 from next_time_notes where id = p_note_id and trip_id = p_trip_id
  ) then
    raise exception 'note not found on this trip';
  end if;

  update trips set debrief_note_id = p_note_id where id = p_trip_id;
end;
$$;

grant execute on function public.set_debrief_note(uuid, uuid) to authenticated;

-- Anon read, modeled on preview_trip_by_token (0008/0031). Gated on the trip
-- actually being over — end_date < current_date is exactly what tripPhase()
-- (src/lib/dates.ts) uses to decide "past" for every date_precision, since
-- end_date always holds the real stored span end. Stats are computed here,
-- once, because the OG image route that renders the shareable PNG runs on an
-- unauthenticated anon client with no access to the app's normal per-request
-- bundle — this is the single source of truth for "87 items" etc., not a
-- second implementation the UI recomputes.
create function public.preview_trip_debrief(p_token uuid)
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
        and i.is_gear and i.status <> 'not_needed'
    ),
    'gear_returned_count', (
      select count(*) from item_claims c
      join items i on i.id = c.item_id
      join lists l on l.id = i.list_id
      where l.trip_id = t.id and l.subgroup_id is null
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

grant execute on function public.preview_trip_debrief(uuid) to anon, authenticated;
