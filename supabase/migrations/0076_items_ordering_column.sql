-- Phase 3 of the live-sync rollout (wpt-live-sync-design/report.md §3.3):
-- "no monotonic column" on items/item_claims means out-of-order delivery
-- between two households mutating close together can't be resolved. This is
-- the required migration the report calls out as non-optional groundwork for
-- Broadcast, independent of the RLS/realtime.send work that follows it.
--
-- `updated_at` + trigger, not a bare `version bigint`: every Tier-1 RPC in
-- 0075 already `returns jsonb` built from `to_jsonb(v_item)`/`to_jsonb(v_claim)`,
-- so a plain timestamp column rides along in that payload for free and reads
-- naturally as an ordering token in a broadcast message — no extra column to
-- thread through every RPC's return shape.
--
-- A trigger, not "the RPC sets it inline": writes to items/item_claims are
-- already RPC-only (AGENTS.md), but a trigger means a future RPC can't
-- forget it the way a forgotten `realtime.send` call silently would (report
-- §6 item 3's exact discipline problem) — this one column is enforced at
-- the table, not by every author remembering it.

alter table items add column updated_at timestamptz not null default now();
alter table item_claims add column updated_at timestamptz not null default now();

create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger items_set_updated_at
  before update on items
  for each row
  execute function public.set_updated_at();

create trigger item_claims_set_updated_at
  before update on item_claims
  for each row
  execute function public.set_updated_at();
