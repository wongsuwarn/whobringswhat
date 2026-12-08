-- A photo attachable to ANY item, gear or not (captain feedback, 2026-08-02).
-- Deliberately independent of the existing gear-photo feature
-- (person_gear.photo_path/photo_url, 0052): that one is a durable,
-- cross-trip memory keyed by (person_key, name_key) and only makes sense
-- once "This is gear" is on — a one-off item ("this exact brand of
-- sunscreen", "what the borrowed cooler looks like") has no durable
-- gear-catalog row to attach a photo to, and shouldn't get one just to
-- carry a picture. This is a plain column on the item itself, no
-- cross-trip memory, no is_gear coupling.
--
-- Same mutual-exclusivity shape as person_gear's photo_path/photo_url pair.
alter table items
  add column item_photo_url text,
  add column item_photo_path text,
  add constraint items_item_photo_exclusive
    check (item_photo_path is null or item_photo_url is null);

-- Storage: reuse the existing public-read gear-photos bucket (0052) rather
-- than a new bucket — same trust model, just a distinct path prefix
-- (`item/<item_id>/...`) so the two features' objects never collide.
--
--  * insert: bucket-only, same reasoning as 0052's own insert policy — a
--    fresh upload always writes to a brand-new random path, nothing to own
--    yet, and the RPC below is what actually gates whether a path gets
--    attached to a real item.
--  * delete: scoped to whoever can write the item's list, via
--    can_write_list() — this is a fact about an item on a list, not a
--    personal record, so any writer should be able to clean up its photo,
--    not just whoever uploaded it. The path's second folder segment is the
--    item id (`item/<item_id>/file.jpg`), not a person-key prefix like
--    0052's policy — there's no person to match here.
create policy "item photos: authenticated insert"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'gear-photos' and (storage.foldername(name))[1] = 'item');

create policy "item photos: list-writer delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'gear-photos'
    and (storage.foldername(name))[1] = 'item'
    and can_write_list((
      select i.list_id from items i
      where i.id = ((storage.foldername(name))[2])::uuid
    ))
  );

-- Tier-1-shaped RPC, gated on can_write_list (any writer, not just the
-- claimant — unlike set_my_gear_photo_for_item, which is deliberately
-- claimant-only because it's writing into that claimant's own durable
-- person_gear record). Mirrors set_my_gear_photo's shape: returns the full
-- (post-update) row so the caller has everything it needs, same as every
-- other single-item mutation in this file.
create or replace function public.set_item_photo(
  p_item_id uuid,
  p_photo_path text default null,
  p_photo_url text default null
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_photo_path is not null and p_photo_url is not null then
    raise exception 'set at most one of photo_path / photo_url';
  end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  update items
  set item_photo_path = p_photo_path,
      item_photo_url = p_photo_url
  where id = p_item_id
  returning * into v_item;

  return v_item;
end;
$$;

grant execute on function public.set_item_photo(uuid, text, text) to authenticated;

-- items_visible (0081, most recently redefined 0105): add the two new plain
-- columns. Not masked — a photo isn't a privacy-sensitive fact the way
-- packed status or a dependent's name is. Full re-paste of the view (same
-- pattern every prior column addition to this view used).
create or replace view public.items_visible
as
select
  i.id, i.list_id, i.name, i.category, i.quantity_needed, i.notes,
  case
    when i.status = 'packed' and not is_item_claimant(i.id)
      then 'claimed'::item_status
    else i.status
  end as status,
  i.meal_id, i.created_by, i.created_at, i.charge_state, i.pack_last,
  i.sort_order, i.for_member_id, i.is_gear, i.updated_at,
  i.borrowed_from, i.borrowed_returned_at, i.to_buy, i.dietary_tags,
  i.item_photo_url, i.item_photo_path
from items i
where exists (
  select 1 from lists l
  where l.id = i.list_id
    and is_trip_member(l.trip_id)
    and list_owner_visible(l.owner_member_id)
);

grant select on public.items_visible to authenticated;
