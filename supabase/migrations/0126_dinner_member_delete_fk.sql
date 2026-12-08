-- Deleting a trip member nulls items.for_member_id and items.last_changed_by
-- (ON DELETE SET NULL). Deleting a meal nulls items.meal_id the same way.
-- On a dinner those columns are content, so items_dinner_edit_guard
-- treated the constraint update as an edit and raised "not authorized"
-- unless the deleter created every affected dish. A guest deleting their
-- own RSVP has no auth.uid(), and the host is not the creator when the
-- dish belongs to someone else, so the delete never committed.
--
-- created_by is not a content column, and item_claims cascade on their
-- own, so those links already deleted cleanly. A caller's own UPDATE is
-- trigger depth 1 and still has to pass the creator rule, including a
-- deliberate clear of for_member_id, last_changed_by or meal_id. The
-- constraint trigger nests this UPDATE (depth > 1) and may only null
-- those FK columns. updated_at is ignored so a later trigger order cannot
-- make the comparison fail. Every other column, including any column
-- added later, has to stay unchanged. Not a dinner: the guard still
-- returns immediately.

create or replace function public.items_dinner_edit_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dinner boolean;
  v_trip uuid;
  v_member_id uuid;
  v_role text;
  v_owner boolean;
  v_content boolean;
  v_fk_null text[] := array['for_member_id', 'last_changed_by', 'meal_id', 'updated_at'];
begin
  select t.is_dinner, t.id into v_dinner, v_trip
  from lists l join trips t on t.id = l.trip_id
  where l.id = old.list_id;
  if coalesce(v_dinner, false) = false then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  v_content := tg_op = 'DELETE' or (
    new.name is distinct from old.name
    or new.category is distinct from old.category
    or new.quantity_needed is distinct from old.quantity_needed
    or new.notes is distinct from old.notes
    or new.course is distinct from old.course
    or new.contains_text is distinct from old.contains_text
    or new.arrival_state is distinct from old.arrival_state
    or new.dietary_tags is distinct from old.dietary_tags
    or new.to_buy is distinct from old.to_buy
    or new.pack_last is distinct from old.pack_last
    or new.charge_state is distinct from old.charge_state
    or new.is_gear is distinct from old.is_gear
    or new.for_member_id is distinct from old.for_member_id
    or new.borrowed_from is distinct from old.borrowed_from
    or new.borrowed_returned_at is distinct from old.borrowed_returned_at
    or new.item_photo_url is distinct from old.item_photo_url
    or new.item_photo_path is distinct from old.item_photo_path
    or new.meal_id is distinct from old.meal_id
    or new.last_changed_by is distinct from old.last_changed_by
    or new.last_changed_at is distinct from old.last_changed_at
    or new.last_changed_field is distinct from old.last_changed_field
  );
  select id, role into v_member_id, v_role from trip_members
  where trip_id = v_trip and user_id = auth.uid();
  v_owner := v_role = 'owner';

  -- Packed and un-packing belong to whoever holds the assigned claim.
  -- A status-only write is otherwise left alone (taking a dish on).
  if tg_op = 'UPDATE'
     and new.status is distinct from old.status
     and (new.status = 'packed' or old.status = 'packed')
     and not exists (
       select 1 from item_claims c
       where c.item_id = old.id
         and c.kind = 'assigned'
         and c.trip_member_id = v_member_id
     ) then
    raise exception 'not authorized';
  end if;

  if not v_content then return new; end if;

  -- FK SET NULL. Depth 1 is a caller's own statement. The only change
  -- allowed here is nulling for_member_id, last_changed_by and/or meal_id.
  if tg_op = 'UPDATE'
     and pg_trigger_depth() > 1
     and (to_jsonb(new) - v_fk_null) = (to_jsonb(old) - v_fk_null)
     and (new.for_member_id is null or new.for_member_id is not distinct from old.for_member_id)
     and (new.last_changed_by is null or new.last_changed_by is not distinct from old.last_changed_by)
     and (new.meal_id is null or new.meal_id is not distinct from old.meal_id)
     and (
       new.for_member_id is distinct from old.for_member_id
       or new.last_changed_by is distinct from old.last_changed_by
       or new.meal_id is distinct from old.meal_id
     )
  then
    return new;
  end if;

  -- The dish's content belongs to its creator. A claim is not an edit.
  -- created_by null is legacy: only the trip owner may edit it. The host
  -- can delete any dish and cannot edit one they did not create.
  if old.created_by is not null and old.created_by = v_member_id then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if old.created_by is null and v_owner then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if tg_op = 'DELETE' and v_owner then return old; end if;

  raise exception 'not authorized';
end;
$$;

revoke all on function public.items_dinner_edit_guard() from public, anon, authenticated;
