import type { SupabaseClient } from "@supabase/supabase-js";
import type { CrewGear, GearPhotoLookup, PersonGear } from "@/types/models";

/**
 * Wrappers around the person_gear RPCs (0048) — see AGENTS.md's "single
 * most important constraint" for why these are RPC calls, not table writes.
 * Kept separate from trips.ts: gear is person-scoped, not trip-scoped.
 */

/** The caller's own cross-trip person identity, or null if they hold no trip yet — see 0048. */
export async function getMyPersonKey(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.rpc("my_person_key");
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function getMyGear(supabase: SupabaseClient): Promise<PersonGear[]> {
  const { data, error } = await supabase.rpc("get_my_gear");
  if (error) throw error;
  return (data ?? []) as PersonGear[];
}

export async function addMyGear(
  supabase: SupabaseClient,
  name: string,
  category: string | null,
): Promise<PersonGear> {
  const { data, error } = await supabase.rpc("add_my_gear", {
    p_name: name,
    p_category: category,
  });
  if (error) throw error;
  return data as PersonGear;
}

export async function updateMyGear(
  supabase: SupabaseClient,
  id: string,
  name: string,
  category: string | null,
): Promise<PersonGear> {
  const { data, error } = await supabase.rpc("update_my_gear", {
    p_person_gear_id: id,
    p_name: name,
    p_category: category,
  });
  if (error) throw error;
  return data as PersonGear;
}

export async function deleteMyGear(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.rpc("delete_my_gear", { p_person_gear_id: id });
  if (error) throw error;
}

/** Sets or clears a gear photo — exactly one of photoPath/photoUrl, or both null to clear. */
export async function setMyGearPhoto(
  supabase: SupabaseClient,
  id: string,
  photoPath: string | null,
  photoUrl: string | null,
): Promise<PersonGear> {
  const { data, error } = await supabase.rpc("set_my_gear_photo", {
    p_person_gear_id: id,
    p_photo_path: photoPath,
    p_photo_url: photoUrl,
  });
  if (error) throw error;
  return data as PersonGear;
}

/** Same as setMyGearPhoto, but for ItemSheet — resolves/creates the person_gear row from the item itself. */
export async function setMyGearPhotoForItem(
  supabase: SupabaseClient,
  itemId: string,
  photoPath: string | null,
  photoUrl: string | null,
): Promise<PersonGear> {
  const { data, error } = await supabase.rpc("set_my_gear_photo_for_item", {
    p_item_id: itemId,
    p_photo_path: photoPath,
    p_photo_url: photoUrl,
  });
  if (error) throw error;
  return data as PersonGear;
}

/** Toggles whether one gear item is visible to people we've shared a trip with. Opt-in, per item, off by default. */
export async function setMyGearShared(
  supabase: SupabaseClient,
  id: string,
  shared: boolean,
): Promise<PersonGear> {
  const { data, error } = await supabase.rpc("set_my_gear_shared", {
    p_person_gear_id: id,
    p_shared: shared,
  });
  if (error) throw error;
  return data as PersonGear;
}

/** What our crew (people we've shared a trip with) has chosen to share — browse-only, never matched against asks. */
export async function getCrewGear(supabase: SupabaseClient): Promise<CrewGear[]> {
  const { data, error } = await supabase.rpc("get_crew_gear");
  if (error) throw error;
  return (data ?? []) as CrewGear[];
}

/** What this trip's crew's gear looks like — matched client-side against items by name. */
export async function getTripGearPhotos(
  supabase: SupabaseClient,
  tripId: string,
): Promise<GearPhotoLookup[]> {
  const { data, error } = await supabase.rpc("get_trip_gear_photos", {
    p_trip_id: tripId,
  });
  if (error) throw error;
  return (data ?? []) as GearPhotoLookup[];
}
