-- Replay today's main read paths and the RPCs whose signatures 0122
-- replaced, as the authenticated role, against a database that has the
-- dinner migrations applied.
--
-- This cluster is not Supabase, so it does not start with Supabase's
-- default GRANT SELECT ON TABLES to authenticated and anon. The block
-- below adds that grant for every ordinary table except the ones
-- migrations narrowed (items: 0084 revoked table SELECT; trip_members:
-- 0097 left a column list, which 0122 extends). guest_device_secrets
-- and dinner_guest_rsvp_attempts stay revoked. Run as a superuser on
-- the local database only.

\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('44444444-4444-4444-8444-444444444444', 'compat@example.test')
on conflict (id) do nothing;

select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', false);

select set_config('replay.trip', (create_trip_with_owner(
  'Compat camp', 'camping', null, null, 'Compat'
)).id::text, false);

select set_config('replay.member', (
  select id::text from trip_members
  where trip_id = current_setting('replay.trip')::uuid
    and user_id = '44444444-4444-4444-8444-444444444444'
), false);

select set_config('replay.list', (
  select id::text from lists
  where trip_id = current_setting('replay.trip')::uuid
  limit 1
), false);

-- main's add_item_to_list named params, no dinner arguments.
select set_config('replay.item', (add_item_to_list(
  p_list_id := current_setting('replay.list')::uuid,
  p_name := 'Tent',
  p_category := 'Sleep',
  p_quantity_needed := 1,
  p_notes := null,
  p_unset_quantity := false
)).id::text, false);

grant usage on schema public to anon, authenticated;

do $$
declare
  r record;
begin
  for r in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname not in (
        'items', 'trip_members', 'guest_device_secrets', 'dinner_guest_rsvp_attempts'
      )
  loop
    execute format('grant select on public.%I to authenticated, anon', r.relname);
  end loop;

  if not has_column_privilege('authenticated', 'public.trip_members', 'attendance', 'SELECT')
     or not has_column_privilege('authenticated', 'public.trip_members', 'extra_adults', 'SELECT')
     or not has_column_privilege('authenticated', 'public.trip_members', 'extra_kids', 'SELECT')
     or not has_column_privilege('authenticated', 'public.trip_members', 'keep_dietary_needs', 'SELECT') then
    raise exception 'new trip_members columns are not selectable by authenticated';
  end if;
  if has_column_privilege('authenticated', 'public.trip_members', 'invite_token', 'SELECT')
     or has_column_privilege('authenticated', 'public.trip_members', 'invited_email', 'SELECT')
     or has_column_privilege('authenticated', 'public.trip_members', 'invited_by', 'SELECT') then
    raise exception '0097 hidden columns became readable';
  end if;
  if has_table_privilege('authenticated', 'public.items', 'SELECT') then
    raise exception 'items table select came back';
  end if;
  if has_table_privilege('anon', 'public.dinner_guest_rsvp_attempts', 'SELECT')
     or has_table_privilege('authenticated', 'public.dinner_guest_rsvp_attempts', 'SELECT') then
    raise exception 'dinner_guest_rsvp_attempts became readable';
  end if;
  if not has_column_privilege('anon', 'public.trip_members', 'attendance', 'SELECT') then
    raise exception 'anon cannot read attendance';
  end if;
end $$;

-- Anon is not a member. Clear the session jwt first: SET ROLE does not,
-- and a leftover sub would make is_trip_member true. The view must return
-- zero rows, not "permission denied for column attendance".
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$
begin
  if (select count(*) from trip_members_visible) <> 0 then
    raise exception 'anon read trip members';
  end if;
end $$;
select 'anon trip_members_visible' as step, count(*) as rows
from trip_members_visible;
reset role;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', false);

set role authenticated;

-- getTrip
select 'getTrip' as step, id, is_dinner
from trips
where id = current_setting('replay.trip')::uuid;

-- getTripMembers: select * on the security_invoker view.
select 'getTripMembers' as step, count(*) as rows
from trip_members_visible
where trip_id = current_setting('replay.trip')::uuid;

-- Claim embed: trip_members:trip_members_visible ( id, display_name, avatar_color )
select 'claim embed' as step, id, display_name, avatar_color
from trip_members_visible
where id = current_setting('replay.member')::uuid;

-- items_visible reads (getItem select *, list embed).
select 'items_visible' as step, count(*) as rows
from items_visible
where list_id = current_setting('replay.list')::uuid;

select 'items_visible embed' as step, i.id as item_id, c.id as claim_id,
       m.id as member_id, m.display_name, m.avatar_color
from items_visible i
left join item_claims c on c.item_id = i.id
left join trip_members_visible m on m.id = c.trip_member_id
where i.list_id = current_setting('replay.list')::uuid;

-- main's update_item named params. Course stays null on a camping item.
select 'update_item' as step,
       (update_item(
         p_item_id := current_setting('replay.item')::uuid,
         p_name := 'Renamed tent',
         p_category := 'Sleep',
         p_quantity_needed := 1,
         p_notes := null,
         p_unset_quantity := false
       )->'item'->>'name') as name,
       (select course from items_visible where id = current_setting('replay.item')::uuid) as course;

select 'add_item_to_list' as step, id
from add_item_to_list(
  p_list_id := current_setting('replay.list')::uuid,
  p_name := 'Stove',
  p_category := 'Kitchen',
  p_quantity_needed := 1,
  p_notes := null,
  p_unset_quantity := false
);

select set_config('replay.claim', (
  claim_item(
    p_item_id := current_setting('replay.item')::uuid,
    p_quantity := 1,
    p_kind := 'assigned',
    p_member_id := null
  )->'claim'->>'id'
), false);

select 'set_claim_quantity' as step, quantity_claimed
from set_claim_quantity(
  p_claim_id := current_setting('replay.claim')::uuid,
  p_quantity := 2
);

select set_config('replay.tag', (
  add_dietary_tag(
    p_trip_member_id := current_setting('replay.member')::uuid,
    p_tag := 'vegetarian'
  )
).id::text, false);

select delete_dietary_tag(p_tag_id := current_setting('replay.tag')::uuid);

select 'clone_trip' as step, id, is_dinner, start_date
from clone_trip(
  p_trip_id := current_setting('replay.trip')::uuid,
  p_name := 'Compat again',
  p_start_date := date '2027-06-01',
  p_end_date := date '2027-06-08',
  p_date_precision := 'day',
  p_location := null,
  p_name_is_auto := false
);

select 'create_demo_trip' as step, id, name, is_dinner from create_demo_trip();
select 'create_demo_event' as step, id, name, is_dinner from create_demo_event();

select 'preview_trip_by_token' as step,
  json_array_length((
    preview_trip_by_token((
      select share_token from trips where id = current_setting('replay.trip')::uuid
    ))
  )->'members') as members,
  (
    (
      preview_trip_by_token((
        select share_token from trips where id = current_setting('replay.trip')::uuid
      ))
    )::jsonb
  )->'members'->0 ? 'id' as has_id;

reset role;

select 'main-compat ok' as result;
