-- Filter "Usually brought" gear suggestions to categories this trip has
-- already demonstrated it cares about, so a picnic doesn't get offered a
-- 2-person tent just because the member brought one camping once.
--
-- Category matching reuses resolve_category_casing's own normalization
-- (lower(trim(...))) rather than inventing a new one.
--
-- Empty-trip edge case (deliberate, not accidental): a trip with zero
-- categorized items yet has no vocabulary to filter against. This falls
-- back to today's unfiltered behavior in that case only — the widget also
-- serves as an onboarding nudge ("here's gear you often bring, want to add
-- it?") before anyone has typed a single item, and suggesting nothing at
-- that exact moment would be a worse first impression than an
-- occasionally-irrelevant suggestion. The moment the trip has one
-- categorized item, filtering switches on.
--
-- No signature change (p_trip_id uuid unchanged) — plain create or replace.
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
