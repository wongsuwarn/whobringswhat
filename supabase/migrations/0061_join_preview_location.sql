-- Add `location` to the anon join preview, needed for the .ics calendar
-- download's LOCATION field. Only the vague `location` field, never
-- `postcode` (a precise address) — same restraint AGENTS.md already
-- documents for postcode ("a point you drive to", not meant to travel as
-- freely as the vague location string), and preview_trip_debrief already
-- exposes `location` on the same anon-capability-token basis, so this is
-- consistent with existing precedent, not a new exposure.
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
        'subgroup_name', sg.name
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
