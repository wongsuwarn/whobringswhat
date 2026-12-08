-- Extend the anonymous join preview with list names and gap counts, so a
-- friend can see what a trip actually needs before creating an account, not
-- just who's coming. Gap semantics must exactly match itemProgress()/
-- itemHasGap() in src/lib/items.ts so this anon count can never diverge from
-- what an authenticated member sees on the same trip: a gap is an item not
-- packed/not_needed whose committed (non-offer) claimed quantity is still
-- short of quantity_needed. Deliberately exposes only {list name, gap_count}
-- per list — never per-item detail or claimant identity, which would leak
-- "who's bringing what" to an anonymous visitor.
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
