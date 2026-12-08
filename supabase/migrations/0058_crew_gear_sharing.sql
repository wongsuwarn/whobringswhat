-- Friends' gear library (viral-growth roadmap #4), browse-only: opt-in,
-- per-item visibility of person_gear to people you've actually shared a
-- trip with — "Priya's gear list has a gazebo" when planning a new one.
--
-- Deliberately narrower than the roadmap's original framing:
--   * Per-ITEM consent (a `shared` flag on each person_gear row), not
--     per-person — more private by default, and each row already stands
--     alone (0048's ownership checks are all per-row).
--   * Default false, nothing inferred from any broader flag — same
--     disclosure-tier discipline as 0055's publish_template_to_web.
--   * BROWSE ONLY. There is deliberately no matching against trip_asks:
--     surfacing "Priya has one" on someone's open ask would convert opt-in
--     visibility into an unwanted public callout — she agreed to be
--     lookupable, not to be volunteered for a specific request. That
--     would also break the app's "descriptive, never prescriptive" rule
--     (see AGENTS.md). get_crew_gear() below is the only new read path,
--     and it returns a plain list for someone to look at, nothing wired
--     to trip_asks at all.
--   * "Tripped with" is cross-trip, via trip_members.person_key — not
--     scoped to a shared CURRENT trip. This is what makes the feature
--     useful on a brand-new trip, but it does mean gear becomes visible
--     to people who aren't on your current trip, which is why /trust and
--     /privacy gain a carve-out in the same commit as this migration.
--   * Field list on get_crew_gear() is deliberately narrow — name,
--     category, photo. No last_trip_id/last_trip_name/times_brought:
--     nothing that would let a browser reconstruct which trip the owner
--     was on, mirroring 0055's preview_template_by_slug field discipline.
--
-- Dependents (trip_members.is_dependent) are minted a null person_key at
-- insert (0042) and can therefore never appear on either side of the crew
-- join below — no special-casing needed.

alter table person_gear add column shared boolean not null default false;

-- get_my_gear (0048/0052) needs one more output column. Changing a
-- `returns table` column list needs drop-first, same as every prior change
-- to this function's shape.
drop function public.get_my_gear();

create function public.get_my_gear()
returns table (
  id uuid,
  name text,
  category text,
  times_brought integer,
  last_trip_id uuid,
  last_trip_name text,
  last_trip_start date,
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  photo_path text,
  photo_url text,
  shared boolean
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_key uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  v_key := my_person_key();
  if v_key is null then
    return;
  end if;

  return query
    select
      pg.id,
      pg.name,
      pg.category,
      pg.times_brought,
      pg.last_trip_id,
      t.name as last_trip_name,
      t.start_date as last_trip_start,
      pg.first_seen_at,
      pg.last_seen_at,
      pg.photo_path,
      pg.photo_url,
      pg.shared
    from person_gear pg
    left join trips t on t.id = pg.last_trip_id
    where pg.person_key = v_key
    order by pg.times_brought desc, pg.last_seen_at desc;
end;
$$;

grant execute on function public.get_my_gear() to authenticated;

-- Toggle, scoped to the caller's own key — same ownership-check shape as
-- set_my_gear_photo.
create or replace function public.set_my_gear_shared(
  p_person_gear_id uuid,
  p_shared boolean
) returns person_gear
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key uuid;
  v_row person_gear;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  v_key := my_person_key();
  if v_key is null or not exists (
    select 1 from person_gear where id = p_person_gear_id and person_key = v_key
  ) then
    raise exception 'not authorized';
  end if;

  update person_gear
  set shared = coalesce(p_shared, false)
  where id = p_person_gear_id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.set_my_gear_shared(uuid, boolean) to authenticated;

-- Read-only: what has the caller's crew opted to share? "Crew" = anyone who
-- has ever shared a trip_id with the caller, deduped by person_key, proven
-- via a plain trip_members self-join (no is_trip_member() call needed —
-- this isn't scoped to one trip). display_name is resolved from the most
-- recent trip_members row for that person_key, since the same person can
-- go by different names on different trips.
create or replace function public.get_crew_gear()
returns table (
  person_key uuid,
  display_name text,
  gear_id uuid,
  name text,
  category text,
  photo_path text,
  photo_url text
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_key uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  v_key := my_person_key();
  if v_key is null then
    return;
  end if;

  return query
  select
    pg.person_key,
    (
      select tm2.display_name from trip_members tm2
      where tm2.person_key = pg.person_key
      order by tm2.joined_at desc
      limit 1
    ) as display_name,
    pg.id as gear_id,
    pg.name,
    pg.category,
    pg.photo_path,
    pg.photo_url
  from person_gear pg
  where pg.shared = true
    and pg.person_key <> v_key
    and exists (
      select 1
      from trip_members mine
      join trip_members theirs
        on theirs.trip_id = mine.trip_id
       and theirs.person_key = pg.person_key
      where mine.person_key = v_key
    )
  order by display_name, pg.name;
end;
$$;

grant execute on function public.get_crew_gear() to authenticated;
