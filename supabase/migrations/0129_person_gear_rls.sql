-- person_gear was meant to have "no client-reachable policy at all" (0043's
-- own comment), served only through security-definer RPCs. But 0043 never
-- enabled row level security on it, so Supabase's default table grants let
-- anyone holding the public anon key read, change or delete every row
-- directly through the REST API.
--
-- Enabling RLS with no policies closes that. Every function that touches
-- person_gear is security definer (accept_gear_suggestion, add_my_gear,
-- delete_my_gear, get_crew_gear, get_my_gear, get_trip_gear_photos,
-- ops_metrics, set_item_status, set_my_gear_photo, set_my_gear_photo_for_item,
-- set_my_gear_shared, suggest_gear_for_trip, update_my_gear) and runs as the
-- table owner, so the app keeps working. No view reads it, and src/ never
-- queries it directly.

alter table public.person_gear enable row level security;

-- Belt and braces: no direct table access for client roles either.
revoke all on table public.person_gear from anon, authenticated;
