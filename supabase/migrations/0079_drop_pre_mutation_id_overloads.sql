-- Fixes a real bug 0078 introduced: AGENTS.md already documents that
-- "adding a parameter to an existing function requires `drop function`
-- first — `create or replace` creates an overload instead of replacing,
-- leaving an ambiguous pair behind." 0078 added a trailing
-- `p_mutation_id uuid default null` to ten RPCs via `create or replace`,
-- reasoning (wrongly) that a defaulted trailing parameter was exempt —
-- it isn't: Postgres function identity is the input parameter TYPE list,
-- and a 5-arg and 6-arg signature are simply two different functions.
-- Verified live after 0078 applied: every one of the ten now has both the
-- pre-0078 signature and the new one.
--
-- Left in place, PostgREST/supabase-js calls made without p_mutation_id
-- would resolve to the OLD overload — the one with no broadcast — making
-- every one of them a silently non-broadcasting RPC. That is precisely the
-- "a forgotten realtime.send call is a silently stale client, with no test
-- that naturally catches it" risk the captain decision itself named.
--
-- Fix: drop each pre-0078 signature by its exact (queried live) argument
-- list, leaving only the broadcasting version.

drop function if exists public.set_item_status(p_item_id uuid, p_status text);
drop function if exists public.claim_item(p_item_id uuid, p_quantity integer, p_kind text, p_member_id uuid);
drop function if exists public.accept_offer(p_claim_id uuid);
drop function if exists public.update_item(p_item_id uuid, p_name text, p_category text, p_quantity_needed integer, p_notes text);
drop function if exists public.set_charge_state(p_item_id uuid, p_state text);
drop function if exists public.set_pack_last(p_item_id uuid, p_value boolean);
drop function if exists public.set_item_for(p_item_id uuid, p_member_id uuid);
drop function if exists public.unclaim_item(p_claim_id uuid);
drop function if exists public.delete_item(p_item_id uuid);
drop function if exists public.post_message(p_trip_id uuid, p_body text, p_item_id uuid, p_ask_id uuid, p_meal_id uuid);

-- No re-grant needed: verified live (pg_default_acl on schema public) that
-- newly created functions already get EXECUTE for authenticated/anon via
-- this project's default privileges, which is how 0078's new six-arg
-- signatures could be called at all before this migration ran.
