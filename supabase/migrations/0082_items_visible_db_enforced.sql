-- 0081's `items_visible` used `security_invoker = true`, which meant the view
-- ran with the RLS/grants of the querying role — it inherited 0070's row
-- filtering for free, but it also meant `items.status` stayed exactly as
-- readable as it always was: `authenticated`/`anon` already hold table-level
-- SELECT on `items` (Supabase's default schema grant), and RLS is row-level,
-- not column-level, so a direct
--   GET /rest/v1/items?select=id,status
-- with any trip member's own token still returned the TRUE status straight
-- past the view. Confirmed live with a real member's token before writing
-- this fix: masked through `items_visible`, unmasked straight off `items`.
-- That is exactly the gap the captain brief called out as the acceptable-but-
-- weaker TypeScript-layer fallback's known limitation — and this project's
-- own standing rule is "the database is the enforcement point, never rely on
-- the UI check alone" (see can_write_list()'s header). A view that only
-- narrows a column while the base table stays fully readable doesn't meet
-- that bar, so this closes it properly instead of shipping it disguised as
-- the stronger approach.
--
-- Fix: `items_visible` now runs AS ITS OWNER (drop security_invoker) with its
-- own explicit row filter, reusing 0070's existing predicate functions
-- (`is_trip_member`, `list_owner_visible`) rather than re-deriving the rule —
-- the same shape 0070's own `items` SELECT policy already uses, just called
-- from the view instead of from a policy. `authenticated`/`anon` then lose
-- table-level SELECT on `items` outright, so the view (and the RPCs, which
-- are all `security definer` and unaffected by this — confirmed none of the
-- non-definer functions in this schema touch `items`) become the only way to
-- read an item at all. The two remaining direct `.from("items")` call sites
-- in the app (`getItem`, `getTripCategories`) move to `items_visible` too.

drop view public.items_visible;

create view public.items_visible
as
select
  i.id,
  i.list_id,
  i.name,
  i.category,
  i.quantity_needed,
  i.notes,
  case
    when i.status = 'packed' and not is_item_claimant(i.id)
      then 'claimed'::item_status
    else i.status
  end as status,
  i.meal_id,
  i.created_by,
  i.created_at,
  i.charge_state,
  i.pack_last,
  i.sort_order,
  i.for_member_id,
  i.is_gear,
  i.updated_at
from items i
where exists (
  select 1 from lists l
  where l.id = i.list_id
    and is_trip_member(l.trip_id)
    and list_owner_visible(l.owner_member_id)
);

-- Only `authenticated` ever legitimately reaches this view — `anon` read
-- paths (the invite preview, the debrief card) go through their own
-- `security definer` functions straight against `items`, unaffected by the
-- revoke below.
grant select on public.items_visible to authenticated;
revoke select on public.items_visible from anon;

revoke select on public.items from authenticated, anon;
