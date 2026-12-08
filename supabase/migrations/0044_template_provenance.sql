-- Templates carrying evidence, not just words: an opt-in "publish" of a
-- finished trip's list that snapshots real facts about the trip it came
-- from (headcount, nights, season, location, open next-time notes as
-- errata) at the moment of publishing.
--
-- Revives `visibility` (0001: "public unused until v1.5") as the real gate
-- for this, per its own comment signalling it was always the intended
-- switch. The provenance columns are frozen write-once at publish time —
-- not a live reference to the source trip, which can be renamed, re-dated
-- or deleted afterwards (same "copy, don't reference" precedent clone_trip
-- already uses for next_time_notes). Item text (template_items) is
-- deliberately NOT frozen — the owner can still fix a typo or update a note
-- after publishing; the provenance claim is about the trip's facts, not the
-- exact wording of every line.

alter table list_templates
  add column trip_headcount integer,
  add column trip_nights integer,
  add column trip_season text check (trip_season in ('winter', 'spring', 'summer', 'autumn')),
  add column trip_location text,
  add column errata text,
  add column published_at timestamptz;

-- Public read: a published template is visible trip-wide, the same way a
-- starter template already is — "owners can view their templates" only
-- covered mine + null-owner, so it needs a genuine drop/recreate to add the
-- public case rather than an ALTER POLICY (the condition itself changes).
drop policy "owners can view their templates" on list_templates;

create policy "owners can view their templates" on list_templates
  for select using (
    owner_user_id = auth.uid() or owner_user_id is null or visibility = 'public'
  );

drop policy "anyone can view starter template items" on template_items;

create policy "anyone can view starter template items" on template_items
  for select using (
    exists (
      select 1 from list_templates
      where list_templates.id = template_items.template_id
        and (
          list_templates.owner_user_id = auth.uid()
          or list_templates.owner_user_id is null
          or list_templates.visibility = 'public'
        )
    )
  );

-- publish_list_as_template: a new, parallel RPC rather than a parameter on
-- save_list_as_template — publishing is more consequential (public, carries
-- real trip facts pulled from live data), so it gets can_write_list's
-- tighter bar rather than save_list_as_template's mere is_trip_member.
create function public.publish_list_as_template(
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

grant execute on function public.publish_list_as_template(uuid, text, text) to authenticated;
