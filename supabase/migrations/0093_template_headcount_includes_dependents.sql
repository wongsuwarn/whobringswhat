-- publish_list_as_template (0044) snapshotted `trip_headcount` as packers
-- only ("not is_dependent"), so a published template's "N people" line
-- undercounted a household with a child on the trip — the same
-- packers-vs-everyone gap found across the app's other headcount displays
-- (captain decision 2026-07-31: every headcount of this kind counts
-- dependants). A dependent still belongs to the gathering the template
-- describes, so the snapshot should count them too.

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

  select t.* into v_trip from trips t
    join lists l on l.trip_id = t.id where l.id = p_list_id;

  insert into list_templates (
    name, description, owner_user_id, source_list_id, visibility, published_at,
    trip_headcount, trip_nights, trip_season, trip_location, errata
  )
  values (
    p_name, p_description, v_uid, p_list_id, 'public', now(),
    (select count(*) from trip_members where trip_id = v_trip.id),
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
