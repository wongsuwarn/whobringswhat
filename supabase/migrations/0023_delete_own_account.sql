-- Self-service account deletion, promised on /trust and not yet real.
--
-- Policy, decided deliberately rather than defaulted into:
--
-- * A trip you own where someone else has already joined is never deleted
--   or silently reassigned by this function — that would destroy or hand
--   off other people's claims and plans without their say-so. The account
--   deletion is blocked instead, same shape as delete_trip already being
--   owner-gated: ask the person to leave that trip (transferring ownership
--   isn't built yet either) or delete it themselves first. The UI checks
--   this eagerly, before showing the button at all, using the same read
--   this function re-checks server-side.
-- * A trip you own that nobody else has joined — solo, or a household
--   you set up that never linked an account — is, for this purpose, your
--   data. It's deleted along with the account, same as the trust page
--   promises for a deleted trip: gone, not archived.
-- * Membership on someone else's trip (you're not the owner) is removed the
--   same way leaving it does — see remove_trip_member (0011): your claims
--   and dietary tags cascade away, your name comes off meals and items you
--   created rather than leaving a ghost.
--
-- This function only does the database half. Deleting the auth.users row
-- itself goes through Supabase's Auth Admin API from a server action (needs
-- the service-role key, which is Auth's own internal tables — sessions,
-- identities, refresh tokens — kept consistent, not something a plain SQL
-- DELETE against auth.users should attempt). See src/app/account/actions.ts.

create or replace function public.trips_blocking_account_deletion()
returns table (id uuid, name text)
language sql
security invoker
set search_path = public
as $$
  select t.id, t.name
  from trips t
  join trip_members me
    on me.trip_id = t.id and me.user_id = auth.uid() and me.role = 'owner'
  where exists (
    select 1 from trip_members other
    where other.trip_id = t.id
      and other.user_id is not null
      and other.user_id <> auth.uid()
  )
  order by t.name;
$$;

grant execute on function public.trips_blocking_account_deletion() to authenticated;

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_blocking record;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select t.name into v_blocking
  from trips t
  join trip_members me
    on me.trip_id = t.id and me.user_id = v_uid and me.role = 'owner'
  where exists (
    select 1 from trip_members other
    where other.trip_id = t.id
      and other.user_id is not null
      and other.user_id <> v_uid
  )
  limit 1;

  if found then
    raise exception
      'You own "%" and others have already joined it — leave it to someone else or delete it first',
      v_blocking.name;
  end if;

  -- Owned trips nobody else has joined: gone with the account, cascading to
  -- lists, items, claims, meals, notes and subgroups (all trip_id ... on
  -- delete cascade — see 0001).
  delete from trips
  where id in (
    select trip_id from trip_members
    where user_id = v_uid and role = 'owner'
  );

  -- Membership on trips owned by others: same cleanup as leaving one
  -- (remove_trip_member, 0011) — item_claims and dietary_tags cascade,
  -- meals.assigned_to and items.created_by/for_member_id null out.
  delete from trip_members where user_id = v_uid;
end;
$$;

grant execute on function public.delete_own_account() to authenticated;
