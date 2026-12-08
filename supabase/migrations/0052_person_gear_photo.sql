-- Photos on gear: what "My Gear" was missing to be genuinely useful when
-- borrowing/sharing across households ("this is Nadia's tent") rather than
-- just a private list of names. Genuinely new infrastructure — no Supabase
-- Storage bucket or upload path exists anywhere in this codebase before
-- this migration.
--
-- Public-read bucket, same "unguessable-path-is-enough-privacy" trust model
-- this app already uses for invite share_tokens — plain <img src>, no
-- signed-URL machinery. Write policies are deliberately narrower than a
-- naive "scope everything to my_person_key()" design:
--
--  * insert: bucket-only, no ownership predicate. A fresh upload always
--    writes to a brand-new random-uuid path, so there's nothing to "own"
--    yet at insert time — the RPCs below are what gate whether a path
--    actually gets attached to *your* person_gear row. Scoping insert to
--    my_person_key() would add real risk for no benefit: this project's
--    JWTs are signed with ECC (P-256), and Supabase has an open bug where
--    auth.uid() isn't reliably visible during RLS evaluation on
--    direct-table INSERT/UPDATE (resolving correctly inside RPC calls and
--    on SELECT) — see the "single most important constraint" note in
--    AGENTS.md. Storage writes go through a separate service but use the
--    same JWT-based RLS mechanism, so there's no strong reason to assume
--    they're immune, and insert doesn't need the check anyway.
--  * delete: scoped to my_person_key() via the path's leading folder
--    segment — this is the check that actually matters, since it stops
--    one signed-in user from deleting another's photo file (paths become
--    visible to trip members through rendered <img> URLs). If the same
--    bug bites here, the failure is graceful: cleanup is called
--    best-effort from the client and a failure just leaves a harmless
--    orphaned file, never blocks the user's actual save.
--  * no update policy — a "replace photo" is always upload-new-path +
--    delete-old-path, never an in-place object update.
--  * no select policy — the bucket is public.

insert into storage.buckets (id, name, public)
values ('gear-photos', 'gear-photos', true)
on conflict (id) do nothing;

create policy "gear photos: authenticated insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'gear-photos');

create policy "gear photos: owner delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'gear-photos'
    and (storage.foldername(name))[1] = my_person_key()::text
  );

-- Schema: a photo belongs to the durable per-person gear record, not to
-- one trip's item instance. Exactly one of the two, or neither.
alter table person_gear
  add column photo_path text,
  add column photo_url text,
  add constraint person_gear_photo_exclusive
    check (photo_path is null or photo_url is null);

-- For the /gear pages, which already have a person_gear_id in hand.
-- Ownership check mirrors update_my_gear/delete_my_gear. Returns the full
-- row (including the *previous* photo_path) so the caller can clean up an
-- orphaned storage object.
create or replace function public.set_my_gear_photo(
  p_person_gear_id uuid,
  p_photo_path text default null,
  p_photo_url text default null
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
  if p_photo_path is not null and p_photo_url is not null then
    raise exception 'set at most one of photo_path / photo_url';
  end if;
  v_key := my_person_key();
  if v_key is null or not exists (
    select 1 from person_gear where id = p_person_gear_id and person_key = v_key
  ) then
    raise exception 'not authorized';
  end if;

  update person_gear
  set photo_path = p_photo_path,
      photo_url = p_photo_url
  where id = p_person_gear_id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.set_my_gear_photo(uuid, text, text) to authenticated;

-- For ItemSheet, which only has an item_id, not a person_gear_id. Only the
-- item's own committed claimant may attach a photo to it — mirrors the
-- myClaim-only-editable pattern already used for claim controls. Finds or
-- creates the matching person_gear row by (person_key, name_key), same
-- upsert shape as add_my_gear (times_brought stays at its column default
-- of 0 on insert per 0050 — attaching a photo isn't a pack), so this works
-- even for a gear item that's never been through /gear or a real pack.
create or replace function public.set_my_gear_photo_for_item(
  p_item_id uuid,
  p_photo_path text default null,
  p_photo_url text default null
) returns person_gear
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key uuid;
  v_trip_id uuid;
  v_member_id uuid;
  v_item_name text;
  v_item_category text;
  v_name_key text;
  v_row person_gear;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_photo_path is not null and p_photo_url is not null then
    raise exception 'set at most one of photo_path / photo_url';
  end if;

  select l.trip_id, i.name, i.category
  into v_trip_id, v_item_name, v_item_category
  from items i join lists l on l.id = i.list_id
  where i.id = p_item_id;
  if v_trip_id is null then raise exception 'item not found'; end if;

  select id into v_member_id from trip_members
  where trip_id = v_trip_id and user_id = v_uid;
  if v_member_id is null then raise exception 'not a trip member'; end if;

  if not exists (
    select 1 from item_claims
    where item_id = p_item_id and trip_member_id = v_member_id and kind = 'assigned'
  ) then
    raise exception 'only your own commitment can carry a photo';
  end if;

  v_key := my_person_key();
  if v_key is null then raise exception 'not authorized'; end if;
  v_name_key := lower(trim(v_item_name));

  insert into person_gear (person_key, name, name_key, category, times_brought)
  values (v_key, trim(v_item_name), v_name_key, v_item_category, 0)
  on conflict (person_key, name_key) do update
    set category = coalesce(person_gear.category, excluded.category)
  returning * into v_row;

  update person_gear
  set photo_path = p_photo_path,
      photo_url = p_photo_url
  where id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.set_my_gear_photo_for_item(uuid, text, text) to authenticated;

-- Cross-member read path: what does this trip's crew's gear look like?
-- Matched client-side by (trip_member_id, name_key) against each is_gear
-- item's assigned claim(s) — no FK between items/item_claims and
-- person_gear, matching by lowercased/trimmed name is the same precedent
-- already used by suggest_gear_for_trip and apply_template_to_list.
create or replace function public.get_trip_gear_photos(p_trip_id uuid)
returns table (
  trip_member_id uuid,
  name_key text,
  photo_path text,
  photo_url text
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not is_trip_member(p_trip_id) then raise exception 'not a trip member'; end if;

  return query
  select tm.id, pg.name_key, pg.photo_path, pg.photo_url
  from trip_members tm
  join person_gear pg on pg.person_key = tm.person_key
  where tm.trip_id = p_trip_id
    and (pg.photo_path is not null or pg.photo_url is not null);
end;
$$;

grant execute on function public.get_trip_gear_photos(uuid) to authenticated;

-- get_my_gear (0048) needs two more output columns. Changing a
-- `returns table` column list needs drop-first, same as adding a
-- parameter — plain create-or-replace can't do it.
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
      pg.photo_url
    from person_gear pg
    left join trips t on t.id = pg.last_trip_id
    where pg.person_key = v_key
    order by pg.times_brought desc, pg.last_seen_at desc;
end;
$$;

grant execute on function public.get_my_gear() to authenticated;
