-- Captain decision (2026-08-01), from real use on the "Memorial Park,
-- Chingford" picnic event: typing "2" into the add-item form's quantity
-- field while also assigning it to someone ("I'll bring it") was read by
-- the app as a stated group requirement ("needs 2"), which the user never
-- intended — he meant "I'm personally bringing 2". A personal contribution
-- and a stated group requirement are different claims and must not be
-- conflated.
--
-- add_item_to_list gains p_unset_quantity, same shape as 0101's
-- update_item.p_unset_quantity: the caller (addItemAction) now creates the
-- item with quantity_needed left null when the item is being assigned to
-- someone at add time, and the typed number becomes that person's
-- item_claims.quantity_claimed instead (via a follow-up claim_item call,
-- unchanged RPC). When nothing is assigned at add time, behavior is exactly
-- as before: the typed number (or the default of 1) becomes quantity_needed,
-- a real stated group target.
--
-- Per AGENTS.md's migration-numbering rule: adding a parameter requires
-- `drop function` first, or `create or replace` leaves an ambiguous
-- overload behind rather than replacing the original.

drop function if exists public.add_item_to_list(uuid, text, text, integer, text);

create function public.add_item_to_list(
  p_list_id uuid,
  p_name text,
  p_category text,
  p_quantity_needed integer,
  p_notes text,
  p_unset_quantity boolean default false
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
  v_trip_id uuid;
  v_uid uuid := auth.uid();
  v_member_id uuid;
  v_sort integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not can_write_list(p_list_id) then raise exception 'not authorized'; end if;

  select trip_id into v_trip_id from lists where id = p_list_id;
  select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
  select coalesce(max(sort_order), 0) + 1 into v_sort from items where list_id = p_list_id;

  insert into items (list_id, name, category, quantity_needed, notes, created_by, sort_order)
  values (
    p_list_id,
    p_name,
    resolve_category_casing(v_trip_id, p_category),
    case when p_unset_quantity then null else coalesce(p_quantity_needed, 1) end,
    nullif(p_notes, ''),
    v_member_id,
    v_sort
  )
  returning * into v_item;

  return v_item;
end;
$$;
