-- The invite preview showed "Fri 1 Jan – Fri 31 Dec" for a year-precision
-- trip — the raw stored span (0015 stores the full span on purpose so date
-- maths keeps working) leaking through the one payload that never learned
-- about date_precision. The join page and the invite's link-unfurl card both
-- render from this preview, so a vague trip looked like a year-long one at
-- the exact moment a stranger decides whether to join. Same signature, so
-- create-or-replace replaces cleanly.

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
    'start_date', t.start_date,
    'end_date', t.end_date,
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
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;
