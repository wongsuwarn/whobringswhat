-- 0130: lock leftover EXECUTE grants on older RPCs, hide two internal
-- helpers from clients, and pin search_path on three functions Advisor
-- flags as mutable. Grants only; no signature or body changes.
--
-- CREATE FUNCTION (and this project's default privileges) grant EXECUTE
-- to PUBLIC, anon and authenticated. REVOKE FROM public alone is not
-- enough (see 0125). SECURITY DEFINER callers keep working: they run as
-- the owner, who retains EXECUTE on their own functions.
--
-- Out of scope (left untouched): intentional anon RPCs, RLS/view helpers,
-- ops/service-role functions, gear-photos storage, trip_members_visible
-- anon SELECT, pgcrypto, items_visible.

-- 1. Internal helpers: only other SECURITY DEFINER functions call these.
revoke all on function public.mint_or_reuse_person_key(uuid) from public, anon, authenticated;
revoke all on function public.list_broadcast_topic(uuid) from public, anon, authenticated;

-- 2. Pin search_path. ALTER FUNCTION ... SET does not change the signature or body.
alter function public.is_person_color(text) set search_path = public;
alter function public.set_updated_at() set search_path = public;
alter function public.dinner_party_size(text, integer, integer) set search_path = public;

-- 3. Older authenticated-only RPCs: same revoke-then-grant pattern as 0125.
-- Exact live identity argument lists from the 2026-12-09 Security Advisor
-- export (0079 retired the pre-mutation_id overloads). `time without time
-- zone` is how Postgres spells `time` in pg_get_function_identity_arguments.
-- Intentionally not listed: anon-reachable RPCs, RLS/view helpers, ops
-- functions, functions 0125 already locked to authenticated, and any
-- live-only function that is not created by these migrations (a fresh
-- DB / CI would fail if this file named it).

revoke all on function public.accept_gear_suggestion(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_gear_suggestion(uuid, uuid, uuid, uuid) to authenticated;
revoke all on function public.accept_offer(uuid, uuid) from public, anon, authenticated;
grant execute on function public.accept_offer(uuid, uuid) to authenticated;
revoke all on function public.add_meal(uuid, date, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.add_meal(uuid, date, text, text, uuid, text, text) to authenticated;
revoke all on function public.add_meal_ingredients(uuid, uuid, text[]) from public, anon, authenticated;
grant execute on function public.add_meal_ingredients(uuid, uuid, text[]) to authenticated;
revoke all on function public.add_my_gear(text, text) from public, anon, authenticated;
grant execute on function public.add_my_gear(text, text) to authenticated;
revoke all on function public.add_next_time_note(uuid, text) from public, anon, authenticated;
grant execute on function public.add_next_time_note(uuid, text) to authenticated;
revoke all on function public.add_trip_member(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.add_trip_member(uuid, text, boolean, text) to authenticated;
revoke all on function public.apply_template_to_list(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.apply_template_to_list(uuid, uuid, uuid[]) to authenticated;
revoke all on function public.apply_template_to_trip(uuid, uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.apply_template_to_trip(uuid, uuid, text, uuid, boolean) to authenticated;
revoke all on function public.assign_member_subgroup(uuid, uuid) from public, anon, authenticated;
grant execute on function public.assign_member_subgroup(uuid, uuid) to authenticated;
revoke all on function public.bulk_update_items(uuid[], text, text) from public, anon, authenticated;
grant execute on function public.bulk_update_items(uuid[], text, text) to authenticated;
revoke all on function public.clear_invite_code(uuid) from public, anon, authenticated;
grant execute on function public.clear_invite_code(uuid) to authenticated;
revoke all on function public.close_ask(uuid) from public, anon, authenticated;
grant execute on function public.close_ask(uuid) to authenticated;
revoke all on function public.confirm_provisional_claim(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_provisional_claim(uuid, uuid) to authenticated;
revoke all on function public.convert_claim_kind(uuid, uuid) from public, anon, authenticated;
grant execute on function public.convert_claim_kind(uuid, uuid) to authenticated;
revoke all on function public.create_list(uuid, text, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.create_list(uuid, text, text, uuid, boolean) to authenticated;
revoke all on function public.create_subgroup(uuid, text) from public, anon, authenticated;
grant execute on function public.create_subgroup(uuid, text) to authenticated;
revoke all on function public.create_trip_with_owner(text, text, date, date, text, text, text, boolean, text, time without time zone, text) from public, anon, authenticated;
grant execute on function public.create_trip_with_owner(text, text, date, date, text, text, text, boolean, text, time without time zone, text) to authenticated;
revoke all on function public.delete_item(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_item(uuid, uuid) to authenticated;
revoke all on function public.delete_list(uuid) from public, anon, authenticated;
grant execute on function public.delete_list(uuid) to authenticated;
revoke all on function public.delete_meal(uuid) from public, anon, authenticated;
grant execute on function public.delete_meal(uuid) to authenticated;
revoke all on function public.delete_message(uuid) from public, anon, authenticated;
grant execute on function public.delete_message(uuid) to authenticated;
revoke all on function public.delete_my_gear(uuid) from public, anon, authenticated;
grant execute on function public.delete_my_gear(uuid) to authenticated;
revoke all on function public.delete_next_time_note(uuid) from public, anon, authenticated;
grant execute on function public.delete_next_time_note(uuid) to authenticated;
revoke all on function public.delete_own_account() from public, anon, authenticated;
grant execute on function public.delete_own_account() to authenticated;
revoke all on function public.delete_subgroup(uuid) from public, anon, authenticated;
grant execute on function public.delete_subgroup(uuid) to authenticated;
revoke all on function public.delete_trip(uuid) from public, anon, authenticated;
grant execute on function public.delete_trip(uuid) to authenticated;
revoke all on function public.get_crew_gear() from public, anon, authenticated;
grant execute on function public.get_crew_gear() to authenticated;
revoke all on function public.get_my_gear() from public, anon, authenticated;
grant execute on function public.get_my_gear() to authenticated;
revoke all on function public.get_trip_gear_photos(uuid) from public, anon, authenticated;
grant execute on function public.get_trip_gear_photos(uuid) to authenticated;
revoke all on function public.import_items(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_items(uuid, jsonb) to authenticated;
revoke all on function public.join_trip_via_code(text, uuid, text) from public, anon, authenticated;
grant execute on function public.join_trip_via_code(text, uuid, text) to authenticated;
revoke all on function public.join_trip_via_member_token(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.join_trip_via_member_token(uuid, uuid, text) to authenticated;
revoke all on function public.join_trip_via_token(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.join_trip_via_token(uuid, uuid, text) to authenticated;
revoke all on function public.mark_thread_read(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_thread_read(uuid, text) to authenticated;
revoke all on function public.member_removal_preview(uuid) from public, anon, authenticated;
grant execute on function public.member_removal_preview(uuid) to authenticated;
revoke all on function public.mint_invite_code(uuid) from public, anon, authenticated;
grant execute on function public.mint_invite_code(uuid) to authenticated;
revoke all on function public.move_item(uuid, text) from public, anon, authenticated;
grant execute on function public.move_item(uuid, text) to authenticated;
revoke all on function public.my_lifetime_stats() from public, anon, authenticated;
grant execute on function public.my_lifetime_stats() to authenticated;
revoke all on function public.my_person_key() from public, anon, authenticated;
grant execute on function public.my_person_key() to authenticated;
revoke all on function public.post_ask(uuid, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.post_ask(uuid, text, text, text, integer, text) to authenticated;
revoke all on function public.post_message(uuid, text, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_message(uuid, text, uuid, uuid, uuid, uuid) to authenticated;
revoke all on function public.publish_list_as_template(uuid, text, text) from public, anon, authenticated;
grant execute on function public.publish_list_as_template(uuid, text, text) to authenticated;
revoke all on function public.publish_template_to_web(uuid) from public, anon, authenticated;
grant execute on function public.publish_template_to_web(uuid) to authenticated;
revoke all on function public.release_my_trip_membership(uuid) from public, anon, authenticated;
grant execute on function public.release_my_trip_membership(uuid) to authenticated;
revoke all on function public.remove_trip_member(uuid) from public, anon, authenticated;
grant execute on function public.remove_trip_member(uuid) to authenticated;
revoke all on function public.resolve_ask(uuid, uuid) from public, anon, authenticated;
grant execute on function public.resolve_ask(uuid, uuid) to authenticated;
revoke all on function public.resolve_category_casing(uuid, text) from public, anon, authenticated;
grant execute on function public.resolve_category_casing(uuid, text) to authenticated;
revoke all on function public.resolve_invite_code(text) from public, anon, authenticated;
grant execute on function public.resolve_invite_code(text) to authenticated;
revoke all on function public.rotate_debrief_token(uuid) from public, anon, authenticated;
grant execute on function public.rotate_debrief_token(uuid) to authenticated;
revoke all on function public.rotate_invite_code(uuid) from public, anon, authenticated;
grant execute on function public.rotate_invite_code(uuid) to authenticated;
revoke all on function public.rotate_share_token(uuid) from public, anon, authenticated;
grant execute on function public.rotate_share_token(uuid) to authenticated;
revoke all on function public.save_list_as_template(uuid, text, text) from public, anon, authenticated;
grant execute on function public.save_list_as_template(uuid, text, text) to authenticated;
revoke all on function public.set_charge_state(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.set_charge_state(uuid, text, uuid) to authenticated;
revoke all on function public.set_claim_returned(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_claim_returned(uuid, boolean) to authenticated;
revoke all on function public.set_debrief_note(uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_debrief_note(uuid, uuid) to authenticated;
revoke all on function public.set_item_borrowed_returned(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_item_borrowed_returned(uuid, boolean) to authenticated;
revoke all on function public.set_item_dietary_tags(uuid, text[], uuid) from public, anon, authenticated;
grant execute on function public.set_item_dietary_tags(uuid, text[], uuid) to authenticated;
revoke all on function public.set_item_for(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_item_for(uuid, uuid, uuid) to authenticated;
revoke all on function public.set_item_gear(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_item_gear(uuid, boolean) to authenticated;
revoke all on function public.set_item_photo(uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_item_photo(uuid, text, text) to authenticated;
revoke all on function public.set_item_to_buy(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.set_item_to_buy(uuid, boolean, uuid) to authenticated;
revoke all on function public.set_list_name(uuid, text) from public, anon, authenticated;
grant execute on function public.set_list_name(uuid, text) to authenticated;
revoke all on function public.set_list_scope(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.set_list_scope(uuid, text, uuid) to authenticated;
revoke all on function public.set_member_anonymize_name(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_member_anonymize_name(uuid, boolean) to authenticated;
revoke all on function public.set_member_color(uuid, text) from public, anon, authenticated;
grant execute on function public.set_member_color(uuid, text) to authenticated;
revoke all on function public.set_my_avatar_color(text) from public, anon, authenticated;
grant execute on function public.set_my_avatar_color(text) to authenticated;
revoke all on function public.set_my_gear_photo(uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_my_gear_photo(uuid, text, text) to authenticated;
revoke all on function public.set_my_gear_photo_for_item(uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_my_gear_photo_for_item(uuid, text, text) to authenticated;
revoke all on function public.set_my_gear_shared(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_my_gear_shared(uuid, boolean) to authenticated;
revoke all on function public.set_my_intro_seen() from public, anon, authenticated;
grant execute on function public.set_my_intro_seen() to authenticated;
revoke all on function public.set_my_preferred_name(text) from public, anon, authenticated;
grant execute on function public.set_my_preferred_name(text) to authenticated;
revoke all on function public.set_next_time_note_done(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_next_time_note_done(uuid, boolean) to authenticated;
revoke all on function public.set_pack_last(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.set_pack_last(uuid, boolean, uuid) to authenticated;
revoke all on function public.subgroup_has_joined_member(uuid) from public, anon, authenticated;
grant execute on function public.subgroup_has_joined_member(uuid) to authenticated;
revoke all on function public.suggest_gear_for_trip(uuid) from public, anon, authenticated;
grant execute on function public.suggest_gear_for_trip(uuid) to authenticated;
revoke all on function public.trips_blocking_account_deletion() from public, anon, authenticated;
grant execute on function public.trips_blocking_account_deletion() to authenticated;
revoke all on function public.unclaim_item(uuid, uuid) from public, anon, authenticated;
grant execute on function public.unclaim_item(uuid, uuid) to authenticated;
revoke all on function public.update_meal(uuid, text, date, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.update_meal(uuid, text, date, text, uuid, text, text) to authenticated;
revoke all on function public.update_my_gear(uuid, text, text) from public, anon, authenticated;
grant execute on function public.update_my_gear(uuid, text, text) to authenticated;
revoke all on function public.update_trip(uuid, text, text, date, date, text, text, boolean, text, time without time zone, text) from public, anon, authenticated;
grant execute on function public.update_trip(uuid, text, text, date, date, text, text, boolean, text, time without time zone, text) to authenticated;
