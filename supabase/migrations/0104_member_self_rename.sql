-- Captain decision (2026-08-01): a member's own display_name, set once at
-- join time, had no way to be changed afterwards — confirmed by grep, no
-- rename/set-name RPC or UI existed for trip_members before this.
--
-- NOT gated by can_see_real_name (0090) directly, even though that function
-- answers "who may act on this member's name" for the anonymize_name toggle
-- it already backs — its both-null-counts-as-one-household carve-out was
-- reasoned for a *read* ("don't hide a kid's name from their own parents on
-- a trip with no households set up"), where failing open is harmless. A
-- write doesn't inherit that: on the common no-households trip every member
-- shares `subgroup_id is null`, so can_see_real_name(anyone) is true for
-- every other member too — it would let any joined adult rename any other
-- joined adult. The rule here is narrower: rename yourself, always: or
-- rename a same-household member who has no account of their own
-- (`user_id is null` — the exact shape a dependent has, since
-- join_trip_member_internal refuses to link a user_id to an is_dependent
-- row) — mirrors the "unlinked members are manageable, linked ones aren't"
-- idiom set_member_dependent's own UI gate and 0014's owner-until-joined
-- allowance already use elsewhere in this file.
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
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_target from trip_members where id = p_member_id;
  if v_target.id is null then raise exception 'not authorized'; end if;

  select * into v_viewer from trip_members
  where trip_id = v_target.trip_id and user_id = v_uid;

  if v_target.user_id = v_uid then
    -- renaming yourself: always allowed
  elsif v_target.user_id is null
      and v_viewer.id is not null
      and v_viewer.subgroup_id is not distinct from v_target.subgroup_id then
    -- renaming an unlinked (no-account) member of your own household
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

grant execute on function public.set_member_display_name(uuid, text) to authenticated;
