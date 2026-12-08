-- Local-only privilege proof for the dinner functions. Run as a superuser
-- after the migrations. Never point this at the linked Supabase project.
--
-- has_function_privilege is true for a role when PUBLIC still holds
-- EXECUTE, so a revoke-from-public is part of what this checks.

\set ON_ERROR_STOP on

create temporary table expected_privilege (
  sig text primary key,
  anon boolean not null,
  authenticated boolean not null
);

insert into expected_privilege (sig, anon, authenticated) values
  ('public.dinner_secret_hash(text)', false, false),
  ('public.broadcast_dinner_state(uuid, uuid)', false, false),
  ('public.dinner_party_size(text, integer, integer)', false, false),
  ('public.dinner_confirmed_headcount(uuid)', false, false),
  ('public.assert_dinner_room(uuid, text, integer, integer, uuid)', false, false),
  ('public.items_dinner_edit_guard()', false, false),
  ('public.join_trip_member_internal(uuid, uuid, text)', false, false),
  ('public.rsvp_dinner_guest(uuid, text, text, integer, integer, text[], text)', true, true),
  ('public.delete_guest_rsvp(text)', true, true),
  ('public.resolve_guest_secret(text)', true, true),
  ('public.dinner_public_facts(uuid)', true, true),
  ('public.preview_trip_by_token(uuid)', true, true),
  ('public.resolve_member_invite_token(uuid)', true, true),
  ('public.create_dinner(text, text, date, time, integer, text, integer, text)', false, true),
  ('public.update_dinner_details(uuid, text, text, text, integer, integer, boolean, date, boolean, time, boolean, uuid)', false, true),
  ('public.set_member_attendance(uuid, text, integer, integer, uuid)', false, true),
  ('public.adopt_guest_rsvp(text, uuid)', false, true),
  ('public.take_dinner_role(uuid, text, text, text, uuid)', false, true),
  ('public.drop_dinner_role(uuid, uuid)', false, true),
  ('public.set_keep_dietary_needs(uuid, boolean)', false, true),
  ('public.copy_saved_dietary_needs(uuid)', false, true),
  ('public.add_dietary_tag(uuid, text)', false, true),
  ('public.delete_dietary_tag(uuid)', false, true),
  ('public.add_item_to_list(uuid, text, text, integer, text, boolean, text, text, text, text[], uuid)', false, true),
  ('public.update_item(uuid, text, text, integer, text, text, uuid, boolean, text, text, text)', false, true),
  ('public.adjust_item_quantity_needed(uuid, integer, uuid)', false, true),
  ('public.set_claim_quantity(uuid, integer)', false, true),
  ('public.claim_item(uuid, integer, text, uuid, uuid)', false, true),
  ('public.create_demo_trip()', false, true),
  ('public.create_demo_event()', false, true),
  ('public.create_demo_dinner()', false, true),
  ('public.clone_trip(uuid, text, date, date, text, text, boolean)', false, true),
  ('public.set_member_dependent(uuid, boolean)', false, true),
  ('public.set_member_display_name(uuid, text)', false, true),
  ('public.set_item_status(uuid, text, uuid)', false, true);

select replace(e.sig, 'public.', '') as function,
  has_function_privilege('public', e.sig::regprocedure, 'execute') as public,
  has_function_privilege('anon', e.sig::regprocedure, 'execute') as anon,
  has_function_privilege('authenticated', e.sig::regprocedure, 'execute') as authenticated,
  has_function_privilege('service_role', e.sig::regprocedure, 'execute') as service_role
from expected_privilege e
order by 1;

do $$
declare
  r record;
begin
  for r in
    select e.sig, e.anon as want_anon, e.authenticated as want_auth,
      has_function_privilege('public', e.sig::regprocedure, 'execute') as got_public,
      has_function_privilege('anon', e.sig::regprocedure, 'execute') as got_anon,
      has_function_privilege('authenticated', e.sig::regprocedure, 'execute') as got_auth
    from expected_privilege e
  loop
    if r.got_public then
      raise exception '% is still executable by public', r.sig;
    end if;
    if r.got_anon is distinct from r.want_anon then
      raise exception '% anon execute is %', r.sig, r.got_anon;
    end if;
    if r.got_auth is distinct from r.want_auth then
      raise exception '% authenticated execute is %', r.sig, r.got_auth;
    end if;
  end loop;
end $$;

select 'privileges ok' as result;
