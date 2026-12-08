-- The invite preview learns about kind (and time).
--
-- The join page and the link-unfurl card both render from this one anon RPC,
-- and it's most new users' first sight of the product. A picnic invite that
-- says "trip" the moment a stranger decides whether to join undoes the whole
-- point of events being first-class. Same signature, so create-or-replace
-- replaces cleanly (as 0024 did).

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
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;
