-- Local-only proof that removing a dinner guest or member still referenced
-- by a dish succeeds, and that a non-creator still cannot edit that dish.
-- Run after the migrations, as a superuser, against the local database.
-- Never point this at the linked Supabase project.
--
-- Before 0126 the cases that null items.for_member_id or
-- items.last_changed_by failed inside items_dinner_edit_guard with
-- SQLSTATE P0001 and message "not authorized". Deleting a meal nulls
-- items.meal_id and failed the same way when the host had not created
-- the dish. created_by ON DELETE SET NULL and an item_claims cascade
-- did not. A non-dinner removal already succeeded; this keeps that.
-- A nested update that nulls one of those FKs and also changes another
-- column must still fail.

\set ON_ERROR_STOP on

begin;

do $$
declare
  v_host uuid := '01260001-0000-4000-8000-000000000001';
  v_member uuid := '01260002-0000-4000-8000-000000000002';
  v_other uuid := '01260003-0000-4000-8000-000000000003';
  v_linker uuid := '01260004-0000-4000-8000-000000000004';
  v_trip trips;
  v_camp trips;
  v_list uuid;
  v_camp_list uuid;
  v_item items;
  v_other_item items;
  v_host_item items;
  v_camp_item items;
  v_meal meals;
  v_guest uuid;
  v_signed uuid;
  v_maker uuid;
  v_host_member uuid;
  v_secret text;
begin
  insert into auth.users (id, email) values
    (v_host, 'host-member-delete@example.test'),
    (v_member, 'member-delete@example.test'),
    (v_other, 'other-member-delete@example.test'),
    (v_linker, 'linker-member-delete@example.test');

  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_trip := create_dinner('Member delete', 'Kitchen');
  select id into v_list from lists where trip_id = v_trip.id;
  select id into v_host_member from trip_members
  where trip_id = v_trip.id and user_id = v_host;

  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_trip.id, v_other, 'Riley', 'member')
  returning id into v_maker;
  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_trip.id, v_member, 'Sam', 'member')
  returning id into v_signed;

  -- (a) Guest created the dish, claimed it, and is named on it.
  v_secret := repeat('a1', 20);
  perform set_config('request.jwt.claim.sub', '', true);
  perform rsvp_dinner_guest(v_trip.share_token, 'Pat', 'in', 0, 0, null, v_secret);
  select id into v_guest from trip_members
  where trip_id = v_trip.id and display_name = 'Pat';
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_item := add_item_to_list(v_list, 'Pat salad', null, 4, null, false, 'side', null, 'ready_to_eat');
  update items set created_by = v_guest where id = v_item.id;
  update trip_members set user_id = v_linker where id = v_guest;
  perform set_config('request.jwt.claim.sub', v_linker::text, true);
  perform claim_item(v_item.id, 2, 'assigned', null, null);
  perform update_item(v_item.id, 'Pat salad', null, 4, 'leaves');
  perform set_item_for(v_item.id, v_guest);
  update trip_members set user_id = null where id = v_guest;
  perform set_config('request.jwt.claim.sub', '', true);
  perform delete_guest_rsvp(v_secret);
  if exists (select 1 from trip_members where id = v_guest) then
    raise exception 'guest rsvp delete left the creator';
  end if;
  if not exists (select 1 from items where id = v_item.id and name = 'Pat salad') then
    raise exception 'guest rsvp delete removed the dish';
  end if;
  if exists (
    select 1 from items
    where id = v_item.id
      and (created_by is not null or for_member_id is not null or last_changed_by is not null)
  ) then
    raise exception 'guest rsvp delete left a member reference';
  end if;
  if exists (select 1 from item_claims where item_id = v_item.id) then
    raise exception 'guest rsvp delete left the claim';
  end if;

  -- (a2) Guest did not create the dish. Claim plus for_member is enough.
  v_secret := repeat('a2', 20);
  perform set_config('request.jwt.claim.sub', '', true);
  perform rsvp_dinner_guest(v_trip.share_token, 'Quinn', 'probably', 1, 0, null, v_secret);
  select id into v_guest from trip_members
  where trip_id = v_trip.id and display_name = 'Quinn';
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  v_item := add_item_to_list(v_list, 'Riley tart', null, 6, null, false, 'dessert', null, 'needs_fridge');
  perform set_item_for(v_item.id, v_guest);
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (v_item.id, v_guest, 1, 'assigned');
  perform set_config('request.jwt.claim.sub', '', true);
  perform delete_guest_rsvp(v_secret);
  if exists (select 1 from trip_members where id = v_guest) then
    raise exception 'guest rsvp delete left the linked guest';
  end if;
  if (select created_by from items where id = v_item.id) is distinct from v_maker
     or (select for_member_id from items where id = v_item.id) is not null
     or exists (select 1 from item_claims where item_id = v_item.id) then
    raise exception 'guest rsvp delete rewrote someone else''s dish';
  end if;

  -- (b) Host removes a guest named on a dish someone else created.
  v_secret := repeat('b1', 20);
  perform set_config('request.jwt.claim.sub', '', true);
  perform rsvp_dinner_guest(v_trip.share_token, 'Alex', 'in', 0, 0, null, v_secret);
  select id into v_guest from trip_members
  where trip_id = v_trip.id and display_name = 'Alex';
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  v_item := add_item_to_list(v_list, 'Riley stew', null, 3, null, false, 'main', null, 'needs_hob');
  perform set_item_for(v_item.id, v_guest);
  update items set last_changed_by = v_guest, last_changed_at = now(), last_changed_field = 'name'
  where id = v_item.id;
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (v_item.id, v_guest, 1, 'assigned');
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  perform remove_trip_member(v_guest);
  if exists (select 1 from trip_members where id = v_guest) then
    raise exception 'host remove left the guest';
  end if;
  if (select created_by from items where id = v_item.id) is distinct from v_maker
     or (select for_member_id from items where id = v_item.id) is not null
     or (select last_changed_by from items where id = v_item.id) is not null
     or exists (select 1 from item_claims where item_id = v_item.id) then
    raise exception 'host remove rewrote the guest link';
  end if;

  -- (c) Host removes a signed-in member who created, claimed and edited.
  perform set_config('request.jwt.claim.sub', v_member::text, true);
  v_item := add_item_to_list(v_list, 'Sam cake', null, 8, null, false, 'dessert', null, 'needs_fridge');
  perform claim_item(v_item.id, 8, 'assigned', null, null);
  perform update_item(v_item.id, 'Sam cake', null, 8, 'nuts');
  perform set_item_for(v_item.id, v_signed);
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  perform remove_trip_member(v_signed);
  if exists (select 1 from trip_members where id = v_signed) then
    raise exception 'host remove left the signed-in member';
  end if;
  if not exists (
    select 1 from items
    where id = v_item.id
      and name = 'Sam cake'
      and created_by is null
      and for_member_id is null
      and last_changed_by is null
  ) or exists (select 1 from item_claims where item_id = v_item.id) then
    raise exception 'host remove damaged the member''s dish';
  end if;

  -- (c2) Same member, linked only from someone else's dish.
  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_trip.id, v_member, 'Sam', 'member')
  returning id into v_signed;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  v_other_item := add_item_to_list(v_list, 'Riley bread', null, 1, null, false, 'side', null, null);
  perform set_item_for(v_other_item.id, v_signed);
  update items
  set last_changed_by = v_signed, last_changed_at = now(), last_changed_field = 'quantity'
  where id = v_other_item.id;
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (v_other_item.id, v_signed, 1, 'assigned');
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  perform remove_trip_member(v_signed);
  if exists (select 1 from trip_members where id = v_signed) then
    raise exception 'host remove left the linked member';
  end if;
  if (select created_by from items where id = v_other_item.id) is distinct from v_maker
     or (select for_member_id from items where id = v_other_item.id) is not null
     or (select last_changed_by from items where id = v_other_item.id) is not null then
    raise exception 'host remove rewrote the other dish';
  end if;

  -- The creator rule is unchanged. for_member and attribution have to be
  -- set first: nulling a column that is already null is not a content edit.
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  perform set_item_for(v_other_item.id, v_maker);
  update items
  set last_changed_by = v_maker, last_changed_at = now(), last_changed_field = 'name'
  where id = v_other_item.id;
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  begin
    perform update_item(v_other_item.id, 'Host stole it', null, 1, null);
    raise exception 'host edited a dish they did not create';
  exception
    when raise_exception then
      if sqlerrm = 'host edited a dish they did not create' then raise; end if;
      if sqlerrm is distinct from 'not authorized' then
        raise exception 'host edit raised %', sqlerrm;
      end if;
  end;
  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_trip.id, v_member, 'Sam', 'member')
  returning id into v_signed;
  perform set_config('request.jwt.claim.sub', v_member::text, true);
  begin
    perform update_item(v_other_item.id, 'Sam stole it', null, 1, null);
    raise exception 'member edited a dish they did not create';
  exception
    when raise_exception then
      if sqlerrm = 'member edited a dish they did not create' then raise; end if;
      if sqlerrm is distinct from 'not authorized' then
        raise exception 'member edit raised %', sqlerrm;
      end if;
  end;
  begin
    perform set_item_for(v_other_item.id, null);
    raise exception 'member cleared for_member on someone else''s dish';
  exception
    when raise_exception then
      if sqlerrm = 'member cleared for_member on someone else''s dish' then raise; end if;
      if sqlerrm is distinct from 'not authorized' then
        raise exception 'member for_member clear raised %', sqlerrm;
      end if;
  end;
  begin
    update items set last_changed_by = null where id = v_other_item.id;
    raise exception 'member nulled attribution on someone else''s dish';
  exception
    when raise_exception then
      if sqlerrm = 'member nulled attribution on someone else''s dish' then raise; end if;
      if sqlerrm is distinct from 'not authorized' then
        raise exception 'member attribution clear raised %', sqlerrm;
      end if;
  end;
  begin
    update items set for_member_id = null where id = v_other_item.id;
    raise exception 'member nulled for_member on someone else''s dish';
  exception
    when raise_exception then
      if sqlerrm = 'member nulled for_member on someone else''s dish' then raise; end if;
      if sqlerrm is distinct from 'not authorized' then
        raise exception 'direct for_member clear raised %', sqlerrm;
      end if;
  end;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  perform update_item(v_other_item.id, 'Riley bread', null, 2, 'warm');
  if (select notes from items where id = v_other_item.id) is distinct from 'warm'
     or (select quantity_needed from items where id = v_other_item.id) is distinct from 2 then
    raise exception 'creator edit did not apply';
  end if;
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  perform delete_item(v_other_item.id);
  if exists (select 1 from items where id = v_other_item.id) then
    raise exception 'host could not delete someone else''s dish';
  end if;

  -- (e) The dinner UI hides meals, but add_meal / delete_meal do not
  -- check is_dinner. Deleting the meal nulls items.meal_id on every
  -- dish that pointed at it, including one the host did not create.
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  v_item := add_item_to_list(v_list, 'Riley pudding', null, 1, null, false, 'dessert', null, null);
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_host_item := add_item_to_list(v_list, 'Host pudding', null, 1, null, false, 'dessert', null, null);
  v_meal := add_meal(v_trip.id, current_date, 'dinner', 'Pudding', null, null);
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  update items set meal_id = v_meal.id where id = v_item.id;
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  update items set meal_id = v_meal.id where id = v_host_item.id;
  begin
    update items set meal_id = null where id = v_item.id;
    raise exception 'host nulled meal_id on someone else''s dish';
  exception
    when raise_exception then
      if sqlerrm = 'host nulled meal_id on someone else''s dish' then raise; end if;
      if sqlerrm is distinct from 'not authorized' then
        raise exception 'host meal_id clear raised %', sqlerrm;
      end if;
  end;
  perform delete_meal(v_meal.id);
  if exists (select 1 from meals where id = v_meal.id) then
    raise exception 'meal delete left the meal';
  end if;
  if (select meal_id from items where id = v_item.id) is not null
     or (select name from items where id = v_item.id) is distinct from 'Riley pudding'
     or (select notes from items where id = v_item.id) is not null
     or (select created_by from items where id = v_item.id) is distinct from v_maker
     or (select meal_id from items where id = v_host_item.id) is not null
     or (select name from items where id = v_host_item.id) is distinct from 'Host pudding' then
    raise exception 'meal delete rewrote a dish';
  end if;

  -- A nested FK null that also changes another column is still an edit.
  -- The extra trigger runs before the guard and rewrites notes whenever
  -- one of those FK columns is nulled.
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  v_item := add_item_to_list(v_list, 'Riley crumble', null, 1, null, false, 'dessert', null, null);
  v_other_item := add_item_to_list(v_list, 'Riley custard', null, 1, null, false, 'dessert', null, null);
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_meal := add_meal(v_trip.id, current_date, 'dinner', 'Crumble', null, null);
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  update items set meal_id = v_meal.id where id = v_item.id;
  perform set_item_for(v_other_item.id, v_signed);
  execute $fn$
    create function public.dinner_member_delete_test_extra()
    returns trigger
    language plpgsql
    as $body$
    begin
      if tg_op = 'UPDATE' and (
        (new.meal_id is null and new.meal_id is distinct from old.meal_id)
        or (new.for_member_id is null and new.for_member_id is distinct from old.for_member_id)
        or (new.last_changed_by is null and new.last_changed_by is distinct from old.last_changed_by)
      ) then
        new.notes := coalesce(old.notes, '') || 'extra';
      end if;
      return new;
    end
    $body$
  $fn$;
  execute 'create trigger aaa_dinner_member_delete_test_extra before update on items for each row execute function public.dinner_member_delete_test_extra()';
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  begin
    perform delete_meal(v_meal.id);
    raise exception 'nested meal null with another column was allowed';
  exception
    when raise_exception then
      if sqlerrm = 'nested meal null with another column was allowed' then raise; end if;
      if sqlerrm is distinct from 'not authorized' then
        raise exception 'nested meal null raised %', sqlerrm;
      end if;
  end;
  if not exists (select 1 from meals where id = v_meal.id)
     or (select meal_id from items where id = v_item.id) is distinct from v_meal.id
     or (select name from items where id = v_item.id) is distinct from 'Riley crumble'
     or (select notes from items where id = v_item.id) is not null then
    raise exception 'refused meal delete changed the dish';
  end if;
  begin
    perform remove_trip_member(v_signed);
    raise exception 'nested member null with another column was allowed';
  exception
    when raise_exception then
      if sqlerrm = 'nested member null with another column was allowed' then raise; end if;
      if sqlerrm is distinct from 'not authorized' then
        raise exception 'nested member null raised %', sqlerrm;
      end if;
  end;
  if not exists (select 1 from trip_members where id = v_signed)
     or (select for_member_id from items where id = v_other_item.id) is distinct from v_signed
     or (select notes from items where id = v_other_item.id) is not null
     or (select created_by from items where id = v_other_item.id) is distinct from v_maker then
    raise exception 'refused member delete changed the dish';
  end if;
  execute 'drop trigger aaa_dinner_member_delete_test_extra on items';
  execute 'drop function public.dinner_member_delete_test_extra()';

  -- (d) The same removal on a trip that is not a dinner.
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_camp := create_trip_with_owner('Camp delete', 'camping', null, null, 'Host');
  select id into v_camp_list from lists where trip_id = v_camp.id limit 1;
  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_camp.id, v_member, 'Sam', 'member')
  returning id into v_signed;
  insert into trip_members (trip_id, user_id, display_name, role)
  values (v_camp.id, v_other, 'Riley', 'member')
  returning id into v_maker;
  perform set_config('request.jwt.claim.sub', v_member::text, true);
  v_camp_item := add_item_to_list(v_camp_list, 'Tent', 'Sleep', 1, null, false);
  perform claim_item(v_camp_item.id, 1, 'assigned', null, null);
  perform update_item(v_camp_item.id, 'Bigger tent', 'Sleep', 1, 'green');
  perform set_item_for(v_camp_item.id, v_signed);
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  v_other_item := add_item_to_list(v_camp_list, 'Stove', 'Cook', 1, null, false);
  perform set_item_for(v_other_item.id, v_signed);
  update items
  set last_changed_by = v_signed, last_changed_at = now(), last_changed_field = 'name'
  where id = v_other_item.id;
  insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
  values (v_other_item.id, v_signed, 1, 'assigned');
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  perform remove_trip_member(v_signed);
  if exists (select 1 from trip_members where id = v_signed) then
    raise exception 'camping remove left the member';
  end if;
  if not exists (select 1 from items where id = v_camp_item.id and name = 'Bigger tent')
     or not exists (select 1 from items where id = v_other_item.id and name = 'Stove') then
    raise exception 'camping remove deleted a dish';
  end if;
  if (select created_by from items where id = v_camp_item.id) is not null
     or (select for_member_id from items where id = v_camp_item.id) is not null
     or (select for_member_id from items where id = v_other_item.id) is not null
     or (select last_changed_by from items where id = v_other_item.id) is not null
     or (select created_by from items where id = v_other_item.id) is distinct from v_maker then
    raise exception 'camping remove left or rewrote a member reference';
  end if;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  perform update_item(v_other_item.id, 'Bigger stove', 'Cook', 1, null);
  if (select name from items where id = v_other_item.id) is distinct from 'Bigger stove' then
    raise exception 'camping edit after removal did not apply';
  end if;
  perform set_config('request.jwt.claim.sub', v_host::text, true);
  v_meal := add_meal(v_camp.id, current_date, 'dinner', 'Supper', null, null);
  update items set meal_id = v_meal.id where id = v_other_item.id;
  perform delete_meal(v_meal.id);
  if exists (select 1 from meals where id = v_meal.id)
     or (select meal_id from items where id = v_other_item.id) is not null
     or (select name from items where id = v_other_item.id) is distinct from 'Bigger stove' then
    raise exception 'camping meal delete rewrote the item';
  end if;
end $$;

rollback;
