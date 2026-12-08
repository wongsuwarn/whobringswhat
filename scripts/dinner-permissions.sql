-- Local-only proof that dinner edits and promises are caller-scoped, and
-- that camping still lets a list writer edit and assign. Also checks the
-- guest-secret length bound and that cloning a dinner keeps the menu as
-- proposals. Run after the migrations, as a superuser, against the local
-- database. Never point this at the linked Supabase project.

do $$
declare
  v_host uuid := '11111111-1111-4111-8111-111111111111';
  v_guest uuid := '22222222-2222-4222-8222-222222222222';
  v_other uuid := '33333333-3333-4333-8333-333333333333';
  v_trip trips;
  v_list uuid;
  v_item items;
  v_copied items;
  v_guest_member uuid;
  v_host_member uuid;
  v_camp trips;
  v_camp_item items;
  v_camp_guest uuid;
  v_json jsonb;
  v_claim uuid;
  v_src trips;
  v_full trips;
  v_clone trips;
  v_secret text := repeat('ab', 20);
begin
  insert into auth.users (id, email) values
    (v_host, 'host@example.test'),
    (v_guest, 'guest@example.test'),
    (v_other, 'other@example.test')
  on conflict (id) do nothing;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_trip := create_dinner('Sunday lunch', 'Ours');
  if v_trip.is_dinner is not true then
    raise exception 'dinner flag missing';
  end if;

  select id into v_host_member from trip_members
  where trip_id = v_trip.id and user_id = v_host;
  select id into v_list from lists where trip_id = v_trip.id;
  v_item := add_item_to_list(v_list, 'Turkey', null, 8, null, false, 'main', null, 'needs_oven');

  insert into trip_members (trip_id, user_id, display_name, role, attendance)
  values (v_trip.id, v_guest, 'Alex', 'member', 'in')
  returning id into v_guest_member;

  perform set_config('request.jwt.claim.sub', v_guest::text, true);
  begin
    perform update_item(v_item.id, 'Not turkey', null, 8, null);
    raise exception 'guest edited the host promise';
  exception
    when raise_exception then
      if sqlerrm = 'guest edited the host promise' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_json := claim_item(v_item.id, 2, 'assigned', null);
  v_claim := (v_json->'claim'->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', v_guest::text, true);
  begin
    perform set_claim_quantity(v_claim, 9);
    raise exception 'guest changed host portions';
  exception
    when raise_exception then
      if sqlerrm = 'guest changed host portions' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;

  begin
    perform claim_item(v_item.id, 1, 'assigned', v_host_member);
    raise exception 'guest claimed in the host name';
  exception
    when raise_exception then
      if sqlerrm = 'guest claimed in the host name' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  begin
    perform claim_item(v_item.id, 1, 'assigned', v_guest_member);
    raise exception 'host claimed in the guest name';
  exception
    when raise_exception then
      if sqlerrm = 'host claimed in the guest name' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;

  perform set_claim_quantity(v_claim, 4);
  if (select quantity_claimed from item_claims where id = v_claim) <> 4 then
    raise exception 'host portions did not change';
  end if;

  perform set_config('request.jwt.claim.sub', v_guest::text, true);
  v_json := claim_item(v_item.id, 1, 'assigned', null);
  v_claim := (v_json->'claim'->>'id')::uuid;
  perform set_claim_quantity(v_claim, 3);
  if (select quantity_claimed from item_claims where id = v_claim) <> 3 then
    raise exception 'guest could not change their own portions';
  end if;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  begin
    perform set_claim_quantity(v_claim, 5);
    raise exception 'host changed guest portions';
  exception
    when raise_exception then
      if sqlerrm = 'host changed guest portions' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_guest::text, true);
  perform claim_item(v_item.id, 4, 'offer', v_guest_member);

  perform set_config('request.jwt.claim.sub', v_guest::text, true);
  begin
    perform update_item(v_item.id, null, null, null, null, null, null, false, null, 'peanuts');
    raise exception 'second claimant changed contains';
  exception
    when raise_exception then
      if sqlerrm = 'second claimant changed contains' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;
  if (select contains_text from items where id = v_item.id) is not null then
    raise exception 'refused contains edit still landed';
  end if;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  perform update_item(v_item.id, null, null, null, null, null, null, false, null, 'sesame');
  if (select contains_text from items where id = v_item.id) is distinct from 'sesame' then
    raise exception 'creator could not set contains';
  end if;

  v_copied := add_item_to_list(v_list, 'Pie', null, 1, null, false);
  perform claim_item(v_copied.id, 1, 'assigned', null);
  perform set_config('request.jwt.claim.sub', v_guest::text, true);
  begin
    perform set_item_status(v_copied.id, 'packed');
    raise exception 'guest packed a dish they do not hold';
  exception
    when raise_exception then
      if sqlerrm = 'guest packed a dish they do not hold' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;
  begin
    update items set status = 'packed' where id = v_copied.id;
    raise exception 'guest packed through a table write';
  exception
    when raise_exception then
      if sqlerrm = 'guest packed through a table write' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  perform set_item_status(v_copied.id, 'packed');
  if (select status from items where id = v_copied.id) is distinct from 'packed' then
    raise exception 'claimant could not pack';
  end if;
  perform set_config('request.jwt.claim.sub', v_guest::text, true);
  begin
    perform set_item_status(v_copied.id, 'claimed');
    raise exception 'guest unpacked someone else''s dish';
  exception
    when raise_exception then
      if sqlerrm = 'guest unpacked someone else''s dish' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  perform set_item_status(v_copied.id, 'claimed');
  if (select status from items where id = v_copied.id) is distinct from 'claimed' then
    raise exception 'claimant could not unpack';
  end if;

  begin
    perform set_member_dependent(v_host_member, true);
    raise exception 'dinner dependent flag was allowed';
  exception
    when raise_exception then
      if sqlerrm = 'dinner dependent flag was allowed' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;
  update trips set max_headcount = 3 where id = v_trip.id;
  update trip_members set is_dependent = true where id = v_guest_member;
  begin
    perform set_member_attendance(v_host_member, 'in', 2, 0);
    raise exception 'dependent row slipped under the cap';
  exception
    when raise_exception then
      if sqlerrm = 'dependent row slipped under the cap' then raise; end if;
      if sqlerrm not like '%This dinner is full.%' then raise; end if;
  end;

  perform delete_item(v_item.id);

  v_camp := create_trip_with_owner('Camp', 'camping', null, null, 'Host');
  select id into v_list from lists where trip_id = v_camp.id limit 1;
  v_camp_item := add_item_to_list(v_list, 'Tent', 'Sleep', 1, null, false);
  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_camp.id, v_guest, 'Alex', 'member')
  returning id into v_camp_guest;
  select id into v_host_member from trip_members
  where trip_id = v_camp.id and user_id = v_host;

  perform set_config('request.jwt.claim.sub', v_guest::text, true);
  perform update_item(v_camp_item.id, 'Bigger tent', 'Sleep', 1, null);
  if (select name from items where id = v_camp_item.id) <> 'Bigger tent' then
    raise exception 'camping edit did not apply';
  end if;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_json := claim_item(v_camp_item.id, 1, 'assigned', v_camp_guest);
  if (v_json->'claim'->>'trip_member_id')::uuid <> v_camp_guest then
    raise exception 'camping assign-to-other failed';
  end if;
  perform set_claim_quantity((v_json->'claim'->>'id')::uuid, 3);
  if (select quantity_claimed from item_claims where id = (v_json->'claim'->>'id')::uuid) <> 3 then
    raise exception 'camping quantity edit did not apply';
  end if;

  begin
    perform delete_guest_rsvp(repeat('a', 31));
    raise exception 'short secret deleted';
  exception
    when raise_exception then
      if sqlerrm = 'short secret deleted' then raise; end if;
      if sqlerrm not like '%not valid%' then raise; end if;
  end;
  begin
    perform delete_guest_rsvp(repeat('b', 129));
    raise exception 'long secret deleted';
  exception
    when raise_exception then
      if sqlerrm = 'long secret deleted' then raise; end if;
      if sqlerrm not like '%not valid%' then raise; end if;
  end;
  if resolve_guest_secret(repeat('c', 31)) is not null
     or resolve_guest_secret(repeat('d', 129)) is not null then
    raise exception 'resolve accepted a secret outside 32-128';
  end if;

  perform set_config('request.jwt.claim.sub', '', true);
  perform rsvp_dinner_guest(
    v_trip.share_token, 'Pat', 'probably', 1, 0, array['nut allergy']::text[], v_secret
  );
  select id into v_guest_member from trip_members
  where trip_id = v_trip.id and display_name = 'Pat';
  select id into v_host_member from trip_members
  where trip_id = v_trip.id and user_id = v_host;

  if exists (
    select 1
    from json_array_elements(preview_trip_by_token(v_trip.share_token)->'members') m
    where m->>'display_name' = 'Pat'
  ) then
    raise exception 'preview offered the guest reply';
  end if;
  if not exists (
    select 1
    from json_array_elements(preview_trip_by_token(v_trip.share_token)->'members') m
    where m->>'id' = v_host_member::text
  ) then
    raise exception 'preview dropped a real member';
  end if;

  perform set_config('request.jwt.claim.sub', v_other::text, true);
  begin
    perform join_trip_via_token(v_trip.share_token, v_guest_member, null);
    raise exception 'join linked the guest reply';
  exception
    when raise_exception then
      if sqlerrm = 'join linked the guest reply' then raise; end if;
      if sqlerrm not like '%already taken%' then raise; end if;
  end;
  if (select user_id from trip_members where id = v_guest_member) is not null then
    raise exception 'join linked the guest row';
  end if;
  if (resolve_guest_secret(v_secret)->>'display_name') is distinct from 'Pat' then
    raise exception 'secret stopped resolving';
  end if;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  begin
    perform set_member_display_name(v_guest_member, 'Patricia');
    raise exception 'host renamed the guest reply';
  exception
    when raise_exception then
      if sqlerrm = 'host renamed the guest reply' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;
  if (select display_name from trip_members where id = v_guest_member) is distinct from 'Pat' then
    raise exception 'guest name changed';
  end if;

  insert into dinner_guest_rsvp_attempts (share_token, created_at)
  select v_trip.share_token, now() from generate_series(1, 20);
  perform set_config('request.jwt.claim.sub', '', true);
  perform rsvp_dinner_guest(
    v_trip.share_token, 'Pat', 'in', 0, 0, null, v_secret
  );
  if (select attendance from trip_members where id = v_guest_member) is distinct from 'in' then
    raise exception 'existing guest reply was throttled';
  end if;
  begin
    perform rsvp_dinner_guest(
      v_trip.share_token, 'Sam', 'probably', 0, 0, null, repeat('cd', 20)
    );
    raise exception 'new guest reply ignored the cap';
  exception
    when raise_exception then
      if sqlerrm = 'new guest reply ignored the cap' then raise; end if;
      if sqlerrm not like '%Too many new replies%' then raise; end if;
  end;

  -- A full new reply still spends one attempt, and rows outside the window go.
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_full := create_dinner('Tight table', 'Ours', null::date, null::time, 1);
  insert into dinner_guest_rsvp_attempts (share_token, created_at)
  values (v_full.share_token, now() - interval '2 hours');
  perform set_config('request.jwt.claim.sub', '', true);
  v_json := rsvp_dinner_guest(
    v_full.share_token, 'Quinn', 'in', 0, 0, null, repeat('gh', 20)
  );
  if v_json->>'error' is distinct from 'This dinner is full.' then
    raise exception 'full reply did not report the cap: %', v_json;
  end if;
  if (select count(*) from dinner_guest_rsvp_attempts where share_token = v_full.share_token) <> 1 then
    raise exception 'full reply did not keep its attempt';
  end if;
  if exists (
    select 1 from dinner_guest_rsvp_attempts
    where share_token = v_full.share_token
      and created_at <= now() - interval '1 hour'
  ) then
    raise exception 'stale attempts were kept';
  end if;
  if exists (
    select 1 from trip_members where trip_id = v_full.id and display_name = 'Quinn'
  ) then
    raise exception 'full reply still created a guest';
  end if;
  if not exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'dinner_guest_rsvp_attempts'
      and c.relrowsecurity
      and not c.relforcerowsecurity
  ) then
    raise exception 'attempts table row security is wrong';
  end if;
  if exists (
    select 1 from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.relname = 'dinner_guest_rsvp_attempts'
  ) then
    raise exception 'attempts table has a policy';
  end if;
  if has_table_privilege('anon', 'public.dinner_guest_rsvp_attempts', 'SELECT')
     or has_table_privilege('authenticated', 'public.dinner_guest_rsvp_attempts', 'SELECT') then
    raise exception 'attempts table is granted';
  end if;

  perform set_config('request.jwt.claim.sub', v_other::text, true);
  begin
    perform adopt_guest_rsvp(repeat('e', 10), v_trip.share_token);
    raise exception 'short adopt worked';
  exception
    when raise_exception then
      if sqlerrm = 'short adopt worked' then raise; end if;
      if sqlerrm not like '%not valid%' then raise; end if;
  end;
  begin
    perform adopt_guest_rsvp(repeat('f', 129), v_trip.share_token);
    raise exception 'long adopt worked';
  exception
    when raise_exception then
      if sqlerrm = 'long adopt worked' then raise; end if;
      if sqlerrm not like '%not valid%' then raise; end if;
  end;
  begin
    perform adopt_guest_rsvp(v_secret, '00000000-0000-4000-8000-000000000099');
    raise exception 'wrong dinner adopted';
  exception
    when raise_exception then
      if sqlerrm = 'wrong dinner adopted' then raise; end if;
      if sqlerrm not like '%not authorized%' then raise; end if;
  end;
  if (select user_id from trip_members where trip_id = v_trip.id and display_name = 'Pat') is not null then
    raise exception 'refused adopt still linked the guest';
  end if;
  perform adopt_guest_rsvp(v_secret, v_trip.share_token);
  if (select user_id from trip_members where trip_id = v_trip.id and display_name = 'Pat') <> v_other then
    raise exception 'adopt did not link the guest';
  end if;
  if exists (
    select 1 from guest_device_secrets s
    join trip_members m on m.id = s.member_id
    where m.trip_id = v_trip.id and m.display_name = 'Pat'
  ) then
    raise exception 'secret survived a successful adopt';
  end if;

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_src := create_dinner(
    'Friendsgiving', 'Maya flat', '2026-11-26', '16:00', 14, 'One oven', 1, 'Maya'
  );
  select id into v_list from lists where trip_id = v_src.id;
  v_item := add_item_to_list(
    v_list, 'Squash salad', 'Food', 5, null, false,
    'side', 'sesame', 'ready_to_eat', array['vegan', 'gluten-free']::text[]
  );
  perform claim_item(v_item.id, 1, 'assigned', null);
  perform take_dinner_role(v_src.id, 'custom', null, 'Carver');
  select id into v_host_member from trip_members
  where trip_id = v_src.id and user_id = v_host;
  perform add_dietary_tag(v_host_member, 'vegetarian');

  v_clone := clone_trip(
    v_src.id, 'Friendsgiving again', '2027-01-01', '2027-01-02', 'day', 'Somewhere', false
  );
  if v_clone.is_dinner is not true then raise exception 'clone lost the dinner'; end if;
  if v_clone.idea is distinct from v_src.idea
     or v_clone.venue is distinct from v_src.venue
     or v_clone.venue_notes is distinct from 'One oven'
     or v_clone.oven_count is distinct from 1
     or v_clone.max_headcount is distinct from 14 then
    raise exception 'clone dropped dinner details';
  end if;
  if v_clone.start_date is not null or v_clone.end_date is not null or v_clone.start_time is not null then
    raise exception 'clone kept the date';
  end if;
  if (select count(*) from item_claims c
      join items i on i.id = c.item_id
      join lists l on l.id = i.list_id
      where l.trip_id = v_clone.id) <> 0 then
    raise exception 'dinner clone copied a claim';
  end if;
  if (select count(*) from dinner_roles where trip_id = v_clone.id) <> 0 then
    raise exception 'dinner clone copied a role';
  end if;
  if (select count(*) from dietary_tags d
      join trip_members m on m.id = d.trip_member_id
      where m.trip_id = v_clone.id) <> 0 then
    raise exception 'dinner clone copied a need';
  end if;
  if (select count(*) from trip_members where trip_id = v_clone.id and attendance is not null) <> 0 then
    raise exception 'dinner clone copied attendance';
  end if;
  select i.* into v_copied
  from items i join lists l on l.id = i.list_id
  where l.trip_id = v_clone.id and i.name = 'Squash salad';
  if v_copied.course is distinct from 'side'
     or v_copied.quantity_needed is distinct from 5
     or v_copied.contains_text is distinct from 'sesame'
     or v_copied.arrival_state is distinct from 'ready_to_eat'
     or not (v_copied.dietary_tags @> array['vegan', 'gluten-free']::text[])
     or v_copied.status is distinct from 'unclaimed' then
    raise exception 'dinner clone dropped the proposal';
  end if;
  if v_copied.created_by is distinct from (
    select id from trip_members where trip_id = v_clone.id and user_id = v_host
  ) then
    raise exception 'dinner clone created_by is not the owner';
  end if;

  v_clone := clone_trip(
    v_camp.id, 'Camp again', '2027-06-01', '2027-06-08', 'day', null, false
  );
  if coalesce(v_clone.is_dinner, false) then
    raise exception 'camping clone became a dinner';
  end if;
  if v_clone.start_date is distinct from date '2027-06-01'
     or v_clone.end_date is distinct from date '2027-06-08' then
    raise exception 'camping clone cleared the date';
  end if;
  if (select count(*) from item_claims c
      join items i on i.id = c.item_id
      join lists l on l.id = i.list_id
      where l.trip_id = v_clone.id and c.provisional and c.kind = 'assigned') < 1 then
    raise exception 'camping clone dropped the provisional claim';
  end if;
end $$;
