-- Reverts 0082. That migration revoked `authenticated`/`anon` SELECT on
-- `items` to close a real gap (a direct PostgREST query against `items`
-- with a trip member's own token still returned the true `packed` status,
-- bypassing `items_visible` entirely — confirmed live). But 0070's
-- `item_claims` and `trip_messages` SELECT policies both reference `items`
-- directly inside their own USING clause, and a policy's USING clause
-- evaluates with the *querying role's* privileges, not elevated — so
-- revoking `items` from `authenticated` broke those policies too, not just
-- the intended direct-`items` read. Every authenticated read of
-- `item_claims` or `trip_messages` started failing with "permission denied
-- for table items" (found immediately in local verification, before this
-- reached any other branch).
--
-- Closing the gap properly means refactoring those two policies onto a
-- shared `security definer` predicate (so they no longer need the calling
-- role to hold a table-level grant on `items`) — real surgery to the same
-- policies 0070's own header calls out as the audited, finite invariant
-- this schema depends on. That is a bigger, riskier change than this task's
-- brief scoped, and the brief explicitly named "disproportionate schema
-- surgery" as the trigger to fall back instead. Reverting to 0081's
-- `items_visible` (masks every read path the app itself uses, via
-- `security_invoker = true`, inheriting 0070's row-level RLS unchanged) and
-- disclosing the residual gap honestly, rather than pushing this fix
-- through under time pressure against the project's most security-critical
-- policies.

grant select on public.items to authenticated, anon;

drop view public.items_visible;

create view public.items_visible
with (security_invoker = true)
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
from items i;

grant select on public.items_visible to authenticated, anon;
