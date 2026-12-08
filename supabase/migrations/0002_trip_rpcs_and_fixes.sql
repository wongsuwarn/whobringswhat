-- Follow-up to 0001_init.sql.
--
-- This project's JWT signing keys are ECC (P-256). Supabase currently has an
-- open platform bug where direct-table INSERT/UPDATE requests don't reliably
-- see auth.uid() during RLS policy evaluation, even though the same session
-- resolves correctly via RPC calls and SELECT reads:
-- https://github.com/supabase/supabase/issues/43066
--
-- Workaround: route mutations that need to trust auth.uid() through
-- security definer RPC functions, which compute auth.uid() once themselves
-- and perform the write server-side rather than relying on RLS to check it
-- on a client-issued INSERT/UPDATE. Revisit this once the upstream bug is
-- fixed — the direct-table policies can stay as defense in depth either way.

create or replace function public.create_trip_with_owner(
  p_name text,
  p_type text,
  p_start_date date,
  p_end_date date,
  p_display_name text
) returns trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_trip trips;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  insert into trips (name, type, start_date, end_date, created_by)
  values (p_name, p_type, p_start_date, p_end_date, v_uid)
  returning * into v_trip;

  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_trip.id, v_uid, p_display_name, 'owner');

  insert into lists (trip_id, name, kind, sort_order)
  values (v_trip.id, 'Packing', 'packing', 0);

  return v_trip;
end;
$$;

grant execute on function public.create_trip_with_owner to authenticated;

-- 0001 defined a select-only policy for trip_members; add insert so a
-- member can be added for themselves (e.g. accepting an invite) once that
-- flow exists. Like all direct-table writes, this is currently unreliable
-- via a plain .insert() because of the bug above — future invite-accept
-- functionality should go through an RPC too, same as trip creation.
create policy "members can add themselves to a trip" on trip_members
  for insert with check (user_id = auth.uid());

-- Diagnostics created while isolating the bug above — no longer needed.
drop function if exists public.debug_jwt();
drop function if exists public.debug_uid_plain();
drop function if exists public.debug_uid_secdef();
