-- Charging is a property of an item, not a kind of list.
--
-- The 'charge' list kind forced you to enter the same physical object twice:
-- a head torch is on your packing list AND on a "To charge" list, and you keep
-- two rows in sync for one thing. The inspiration spreadsheet did exactly this
-- — Kindles, Torch, Lantern and a battery pack all appear on both its pack
-- sheet and its charge sheet.
--
-- Worse, once lists could belong to a subgroup, "To charge" multiplied by the
-- cross product: one per couple plus one for the group, for what should be a
-- single night-before sweep.
--
-- So: charge state lives on the item, and "To charge" becomes a view across
-- every list in the trip. Packed and charged are independent — a head torch
-- can be packed and flat, which is the failure worth catching.
--
-- Shopping stays a real list kind: a shopping list holds things you never pack
-- (milk, bread, marshmallows), so it isn't a filtered view of a packing list.

create type charge_state as enum ('needs_charge', 'charged');

-- null = this item has nothing to charge, which is almost everything.
alter table items add column charge_state charge_state;

create index items_charge_state_idx on items (charge_state)
  where charge_state is not null;

-- Any pre-existing 'charge' lists become plain custom lists; their items are
-- flagged as needing a charge so nothing is silently dropped. (No such lists
-- exist yet, but a migration that only works on one database is a trap.)
update items
set charge_state = 'needs_charge'
where list_id in (select id from lists where kind = 'charge')
  and charge_state is null;

update lists set kind = 'custom' where kind = 'charge';

create or replace function public.set_charge_state(
  p_item_id uuid,
  p_state text
) returns items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item items;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  update items
  set charge_state = nullif(p_state, '')::charge_state
  where id = p_item_id
  returning * into v_item;

  return v_item;
end;
$$;

grant execute on function public.set_charge_state(uuid, text) to authenticated;
