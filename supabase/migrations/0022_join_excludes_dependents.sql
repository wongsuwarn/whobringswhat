-- A dependent never holds a claim on their own name. is_dependent marks
-- someone who doesn't pack their own bag (a small child), so the join page's
-- "which one are you?" must not offer them — Alfie can't be an account.
-- The preview needs to say who's a dependent so the UI can filter, and
-- join_trip_via_token must refuse the claim server-side regardless of what
-- the UI showed. Neither function changes signature, so create-or-replace
-- replaces cleanly (no overload risk).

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
    'start_date', t.start_date,
    'end_date', t.end_date,
    'members', coalesce((
      select json_agg(json_build_object(
        'id', m.id,
        'display_name', m.display_name,
        'linked', m.user_id is not null,
        'is_dependent', m.is_dependent,
        'subgroup_name', sg.name
      ) order by m.joined_at)
      from trip_members m
      left join trip_subgroups sg on sg.id = m.subgroup_id
      where m.trip_id = t.id
    ), '[]'::json)
  )
  from trips t
  where t.share_token = p_token;
$$;

create or replace function public.join_trip_via_token(
  p_token uuid,
  p_member_id uuid default null,
  p_display_name text default null
) returns trip_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_id uuid;
  v_member trip_members;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select id into v_trip_id from trips where share_token = p_token;
  if v_trip_id is null then raise exception 'invalid invite link'; end if;

  -- Already joined: idempotent, hand back the existing membership.
  select * into v_member from trip_members
  where trip_id = v_trip_id and user_id = v_uid;
  if found then return v_member; end if;

  if p_member_id is not null then
    -- "That's me": link this account to a named member nobody owns yet.
    -- Never a dependent — they don't pack their own bag, let alone sign in.
    update trip_members
    set user_id = v_uid
    where id = p_member_id and trip_id = v_trip_id
      and user_id is null and not is_dependent
    returning * into v_member;
    if not found then
      raise exception 'that name is already taken';
    end if;
  else
    if coalesce(trim(p_display_name), '') = '' then
      raise exception 'name is required';
    end if;
    insert into trip_members (trip_id, user_id, display_name)
    values (v_trip_id, v_uid, trim(p_display_name))
    returning * into v_member;
  end if;

  return v_member;
end;
$$;
