-- Review pass 2. Signatures and result shapes of every function main calls
-- stay as they are. The new checks run only where a dinner guest row, a
-- dinner cap, or a dinner dish is involved. Camping rows have no
-- guest_device_secrets, so the join and preview filters exclude nothing.

-- A guest RSVP is not a name someone can claim. Linking stays on
-- adopt_guest_rsvp, which checks the device secret.
create or replace function public.join_trip_member_internal(
  p_trip_id uuid,
  p_member_id uuid,
  p_display_name text
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member trip_members;
  v_my_color text := (
    select avatar_color from trip_members
    where user_id = v_uid and avatar_color is not null limit 1
  );
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_member from trip_members
  where trip_id = p_trip_id and user_id = v_uid;
  if found then return v_member; end if;

  if p_member_id is not null then
    update trip_members
    set user_id = v_uid,
        avatar_color = coalesce(v_my_color, avatar_color),
        invited_email = null,
        invited_by = null
    where id = p_member_id and trip_id = p_trip_id
      and user_id is null and not is_dependent
      and not exists (
        select 1 from guest_device_secrets s where s.member_id = trip_members.id
      )
    returning * into v_member;
    if not found then
      raise exception 'that name is already taken';
    end if;
  else
    if coalesce(trim(p_display_name), '') = '' then
      raise exception 'name is required';
    end if;
    insert into trip_members (trip_id, user_id, display_name, person_key, avatar_color)
    values (p_trip_id, v_uid, trim(p_display_name),
            mint_or_reuse_person_key(v_uid), v_my_color)
    returning * into v_member;
  end if;

  return v_member;
end;
$$;

revoke all on function public.join_trip_member_internal(uuid, uuid, text) from public, anon, authenticated;

-- Same json keys as 0116. Guest RSVP rows are omitted from members, so the
-- join screen cannot offer them. A camping preview has no such rows.
create or replace function public.preview_trip_by_token(p_token uuid)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'id', t.id,
    'name', t.name,
    'type', t.type,
    'kind', t.kind,
    'location', t.location,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'start_time', t.start_time,
    'date_precision', t.date_precision,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m.id,
        'display_name', case
          when m.is_dependent and m.anonymize_name and not can_see_real_name(m.id)
            then left(m.display_name, 1) || '.'
          else m.display_name
        end,
        'linked', m.user_id is not null,
        'is_dependent', m.is_dependent,
        'subgroup_name', sg.name,
        'avatar_color', m.avatar_color
      ) order by m.joined_at)
      from trip_members m
      left join trip_subgroups sg on sg.id = m.subgroup_id
      where m.trip_id = t.id
        and not exists (
          select 1 from guest_device_secrets s where s.member_id = m.id
        )
    ), '[]'::json),
    'lists', coalesce((
      select json_agg(json_build_object(
        'id', l.id,
        'name', l.name,
        'gap_count', (
          select count(*)
          from items i
          where i.list_id = l.id
            and i.status <> 'not_needed'
            and (
              select case
                when i.quantity_needed is null
                  then i.status <> 'packed' and coalesce(sum(c.quantity_claimed), 0) = 0
                else coalesce(sum(c.quantity_claimed), 0) < i.quantity_needed
              end
              from item_claims c
              where c.item_id = i.id and c.kind <> 'offer'
            )
        ),
        'items', list_preview_items(l.id)
      ) order by l.sort_order)
      from lists l
      where l.trip_id = t.id
        and l.owner_member_id is null
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;

create or replace function public.resolve_member_invite_token(p_token uuid)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'id', t.id,
    'name', t.name,
    'type', t.type,
    'kind', t.kind,
    'location', t.location,
    'start_date', t.start_date,
    'end_date', t.end_date,
    'start_time', t.start_time,
    'date_precision', t.date_precision,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m2.id,
        'display_name', case
          when m2.is_dependent and m2.anonymize_name and not can_see_real_name(m2.id)
            then left(m2.display_name, 1) || '.'
          else m2.display_name
        end,
        'linked', m2.user_id is not null,
        'is_dependent', m2.is_dependent,
        'subgroup_name', sg.name,
        'avatar_color', m2.avatar_color
      ) order by m2.joined_at)
      from trip_members m2
      left join trip_subgroups sg on sg.id = m2.subgroup_id
      where m2.trip_id = t.id
        and not exists (
          select 1 from guest_device_secrets s where s.member_id = m2.id
        )
    ), '[]'::json),
    'lists', coalesce((
      select json_agg(json_build_object(
        'id', l.id,
        'name', l.name,
        'gap_count', (
          select count(*)
          from items i
          where i.list_id = l.id
            and i.status <> 'not_needed'
            and (
              select case
                when i.quantity_needed is null
                  then i.status <> 'packed' and coalesce(sum(c.quantity_claimed), 0) = 0
                else coalesce(sum(c.quantity_claimed), 0) < i.quantity_needed
              end
              from item_claims c
              where c.item_id = i.id and c.kind <> 'offer'
            )
        ),
        'items', list_preview_items(l.id)
      ) order by l.sort_order)
      from lists l
      where l.trip_id = t.id
        and l.owner_member_id is null
    ), '[]'::json),
    'preselect_member_id', m.id,
    'preselect_name', m.display_name,
    'already_joined', m.user_id is not null
  )
  from trip_members m
  join trips t on t.id = m.trip_id
  where m.invite_token = p_token;
$$;

-- Children on a dinner are extra_kids, not a dependent member row.
create or replace function public.set_member_dependent(
  p_member_id uuid,
  p_is_dependent boolean
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member trip_members;
  v_trip_id uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select trip_id into v_trip_id from trip_members where id = p_member_id;
  if v_trip_id is null or not is_trip_member(v_trip_id) then
    raise exception 'not authorized';
  end if;
  if exists (select 1 from trips where id = v_trip_id and is_dinner) then
    raise exception 'not authorized';
  end if;

  if p_is_dependent and (select user_id from trip_members where id = p_member_id) is not null then
    raise exception 'someone with an account packs their own bag';
  end if;

  update trip_members set is_dependent = coalesce(p_is_dependent, false)
  where id = p_member_id
  returning * into v_member;

  return v_member;
end;
$$;

-- A guest reply is not an unlinked household member. Both-null subgroup
-- ids must not count as one household for that row. Renaming yourself
-- still works, and a guest row's user_id is null so it cannot be yours.
create or replace function public.set_member_display_name(
  p_member_id uuid,
  p_name text
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member trip_members;
  v_target trip_members;
  v_viewer trip_members;
  v_guest boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_target from trip_members where id = p_member_id;
  if v_target.id is null then raise exception 'not authorized'; end if;

  select * into v_viewer from trip_members
  where trip_id = v_target.trip_id and user_id = v_uid;

  v_guest := exists (
    select 1 from guest_device_secrets s where s.member_id = v_target.id
  );

  if v_target.user_id = v_uid then
    null;
  elsif v_guest then
    -- Both subgroup ids being null is one household for a camping rename.
    -- A guest reply is not that: the secret is the marker, and this row
    -- is not the caller's own (its user_id is null).
    raise exception 'not authorized';
  elsif v_target.user_id is null
      and v_viewer.id is not null
      and v_viewer.subgroup_id is not distinct from v_target.subgroup_id then
    null;
  else
    raise exception 'not authorized';
  end if;

  if coalesce(trim(p_name), '') = '' then
    raise exception 'name is required';
  end if;

  update trip_members set display_name = trim(p_name)
  where id = p_member_id
  returning * into v_member;

  return v_member;
end;
$$;

-- 0081's body. On a dinner, packed and un-packing require the caller's own
-- assigned claim, and packing does not invent that claim. Camping still
-- packs-and-claims when nobody has one.
create or replace function public.set_item_status(
  p_item_id uuid,
  p_status text,
  p_mutation_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_member_id uuid;
  v_claim_count int;
  v_item items;
  v_claim item_claims;
  v_is_gear boolean;
  v_topic text;
  v_dinner boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select l.trip_id, t.is_dinner into v_trip_id, v_dinner
  from items i
  join lists l on l.id = i.list_id
  join trips t on t.id = l.trip_id
  where i.id = p_item_id;
  if v_trip_id is null or not can_write_list((select list_id from items where id = p_item_id)) then
    raise exception 'not authorized';
  end if;

  if coalesce(v_dinner, false)
     and (
       p_status = 'packed'
       or exists (select 1 from items where id = p_item_id and status = 'packed')
     )
     and not exists (
       select 1 from item_claims c
       join trip_members m on m.id = c.trip_member_id
       where c.item_id = p_item_id and c.kind = 'assigned' and m.user_id = v_uid
     ) then
    raise exception 'not authorized';
  end if;

  if p_status in ('packed', 'need_to_buy') then
    select count(*) into v_claim_count from item_claims where item_id = p_item_id;
    if v_claim_count = 0 then
      select id into v_member_id from trip_members where trip_id = v_trip_id and user_id = v_uid;
      if v_member_id is not null then
        insert into item_claims (item_id, trip_member_id, quantity_claimed, kind)
        values (p_item_id, v_member_id, 1, 'assigned')
        on conflict (item_id, trip_member_id, kind) do nothing
        returning * into v_claim;
      end if;
    end if;
  end if;

  if p_status = 'packed' then
    select is_gear into v_is_gear from items where id = p_item_id;
    if v_is_gear then
      insert into person_gear (person_key, name, name_key, category, last_trip_id)
      select tm.person_key, i.name, lower(trim(i.name)), i.category, v_trip_id
      from item_claims c
      join trip_members tm on tm.id = c.trip_member_id
      join items i on i.id = c.item_id
      where c.item_id = p_item_id and c.kind = 'assigned' and tm.person_key is not null
      on conflict (person_key, name_key) do update
        set times_brought = person_gear.times_brought + 1,
            last_seen_at = now(),
            last_trip_id = excluded.last_trip_id,
            category = excluded.category;
    end if;
  end if;

  update items set status = p_status::item_status where id = p_item_id returning * into v_item;

  v_topic := list_broadcast_topic(v_item.list_id);
  if v_topic is not null then
    perform realtime.send(
      jsonb_build_object(
        'op', 'set_item_status',
        'mutation_id', p_mutation_id,
        'item', mask_item_status_for_broadcast(v_item),
        'claim', case when v_claim.id is null then null else to_jsonb(v_claim) end
      ),
      'mutation',
      v_topic,
      true
    );
  end if;

  return jsonb_build_object(
    'item', to_jsonb(v_item),
    'claim', case when v_claim.id is null then null else to_jsonb(v_claim) end
  );
end;
$$;

-- Default privileges grant execute to public (and, on Supabase, to anon and
-- authenticated) at create time. Revoke that, then grant only the roles that
-- should call each function. Helpers stay unreachable. Anon is limited to
-- the four guest-door reads and writes.
revoke all on function public.dinner_secret_hash(text) from public, anon, authenticated;
revoke all on function public.broadcast_dinner_state(uuid, uuid) from public, anon, authenticated;
revoke all on function public.dinner_party_size(text, integer, integer) from public, anon, authenticated;
revoke all on function public.dinner_confirmed_headcount(uuid) from public, anon, authenticated;
revoke all on function public.assert_dinner_room(uuid, text, integer, integer, uuid) from public, anon, authenticated;
revoke all on function public.items_dinner_edit_guard() from public, anon, authenticated;

revoke all on function public.rsvp_dinner_guest(uuid, text, text, integer, integer, text[], text) from public, anon, authenticated;
grant execute on function public.rsvp_dinner_guest(uuid, text, text, integer, integer, text[], text) to anon, authenticated;
revoke all on function public.delete_guest_rsvp(text) from public, anon, authenticated;
grant execute on function public.delete_guest_rsvp(text) to anon, authenticated;
revoke all on function public.resolve_guest_secret(text) from public, anon, authenticated;
grant execute on function public.resolve_guest_secret(text) to anon, authenticated;
revoke all on function public.dinner_public_facts(uuid) from public, anon, authenticated;
grant execute on function public.dinner_public_facts(uuid) to anon, authenticated;

revoke all on function public.create_dinner(text, text, date, time, integer, text, integer, text) from public, anon, authenticated;
grant execute on function public.create_dinner(text, text, date, time, integer, text, integer, text) to authenticated;
revoke all on function public.update_dinner_details(uuid, text, text, text, integer, integer, boolean, date, boolean, time, boolean, uuid) from public, anon, authenticated;
grant execute on function public.update_dinner_details(uuid, text, text, text, integer, integer, boolean, date, boolean, time, boolean, uuid) to authenticated;
revoke all on function public.set_member_attendance(uuid, text, integer, integer, uuid) from public, anon, authenticated;
grant execute on function public.set_member_attendance(uuid, text, integer, integer, uuid) to authenticated;
revoke all on function public.adopt_guest_rsvp(text, uuid) from public, anon, authenticated;
grant execute on function public.adopt_guest_rsvp(text, uuid) to authenticated;
revoke all on function public.take_dinner_role(uuid, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.take_dinner_role(uuid, text, text, text, uuid) to authenticated;
revoke all on function public.drop_dinner_role(uuid, uuid) from public, anon, authenticated;
grant execute on function public.drop_dinner_role(uuid, uuid) to authenticated;
revoke all on function public.set_keep_dietary_needs(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_keep_dietary_needs(uuid, boolean) to authenticated;
revoke all on function public.copy_saved_dietary_needs(uuid) from public, anon, authenticated;
grant execute on function public.copy_saved_dietary_needs(uuid) to authenticated;
revoke all on function public.add_dietary_tag(uuid, text) from public, anon, authenticated;
grant execute on function public.add_dietary_tag(uuid, text) to authenticated;
revoke all on function public.delete_dietary_tag(uuid) from public, anon, authenticated;
grant execute on function public.delete_dietary_tag(uuid) to authenticated;
revoke all on function public.add_item_to_list(uuid, text, text, integer, text, boolean, text, text, text, text[], uuid) from public, anon, authenticated;
grant execute on function public.add_item_to_list(uuid, text, text, integer, text, boolean, text, text, text, text[], uuid) to authenticated;
revoke all on function public.update_item(uuid, text, text, integer, text, text, uuid, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.update_item(uuid, text, text, integer, text, text, uuid, boolean, text, text, text) to authenticated;
revoke all on function public.adjust_item_quantity_needed(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.adjust_item_quantity_needed(uuid, integer, uuid) to authenticated;
revoke all on function public.set_claim_quantity(uuid, integer) from public, anon, authenticated;
grant execute on function public.set_claim_quantity(uuid, integer) to authenticated;
revoke all on function public.claim_item(uuid, integer, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_item(uuid, integer, text, uuid, uuid) to authenticated;
revoke all on function public.create_demo_trip() from public, anon, authenticated;
grant execute on function public.create_demo_trip() to authenticated;
revoke all on function public.create_demo_event() from public, anon, authenticated;
grant execute on function public.create_demo_event() to authenticated;
revoke all on function public.create_demo_dinner() from public, anon, authenticated;
grant execute on function public.create_demo_dinner() to authenticated;
revoke all on function public.clone_trip(uuid, text, date, date, text, text, boolean) from public, anon, authenticated;
grant execute on function public.clone_trip(uuid, text, date, date, text, text, boolean) to authenticated;
revoke all on function public.preview_trip_by_token(uuid) from public, anon, authenticated;
grant execute on function public.preview_trip_by_token(uuid) to anon, authenticated;
revoke all on function public.resolve_member_invite_token(uuid) from public, anon, authenticated;
grant execute on function public.resolve_member_invite_token(uuid) to anon, authenticated;
revoke all on function public.set_member_dependent(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_member_dependent(uuid, boolean) to authenticated;
revoke all on function public.set_member_display_name(uuid, text) from public, anon, authenticated;
grant execute on function public.set_member_display_name(uuid, text) to authenticated;
revoke all on function public.set_item_status(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.set_item_status(uuid, text, uuid) to authenticated;
