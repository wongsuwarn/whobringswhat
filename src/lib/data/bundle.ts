import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getTrip,
  getTripLists,
  getTripMeals,
  getTripMembers,
  getTripSubgroups,
} from "./trips";
import { getAsks } from "./asks";
import { getMyPersonKey, getTripGearPhotos } from "./gear";
import { getMyThreadReads, getTripMessages } from "./messages";
import { buildThreads, type Thread } from "@/lib/messages";
import { vocab } from "@/lib/vocab";
import { isWithinForecastWindow } from "@/lib/dates";
import { isUuid } from "@/lib/ids";
import { getTripWeather, type TripWeather } from "@/lib/weather";
import type { GearPhotoLookup, Meal } from "@/types/models";

function resolveGearPhotoUrl(
  supabase: Awaited<ReturnType<typeof createClient>>,
  g: GearPhotoLookup,
): string {
  return g.photo_path
    ? supabase.storage.from("gear-photos").getPublicUrl(g.photo_path).data.publicUrl
    : g.photo_url!;
}

/**
 * Everything the trip layout and its tab pages both need, fetched once per
 * request. React's cache() dedupes across layout + page, which is what lets
 * the layout afford a tab badge without doubling every query.
 */
export const getTripBundle = cache(async (tripId: string) => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Signed out isn't a dead end: a deep link into a trip (someone forwarded
  // a page, a phone re-opened an old tab) resumes right here after login.
  if (!user) redirect(`/login?next=${encodeURIComponent(`/trips/${tripId}`)}`);

  // A mangled id is a bad address, not a server fault: skip the queries
  // (PostgREST would 400 on the uuid cast) and let callers notFound() it.
  if (!isUuid(tripId)) {
    return {
      supabase,
      user,
      trip: null,
      lists: [],
      members: [],
      packers: [],
      subgroups: [],
      asks: [],
      meals: [] as Meal[],
      threads: new Map<string, Thread>(),
      currentMember: null,
      myPersonKey: null,
      isGroupTrip: false,
      vocab: vocab("trip"),
      weather: null as TripWeather | null,
    };
  }

  const tripPromise = getTrip(supabase, tripId);
  // Chained off tripPromise rather than awaited separately, so the weather
  // fetch (when eligible) runs in parallel with everything else instead of
  // adding its own latency after the rest of the bundle resolves. The
  // eligibility check happens as soon as trip is known, before any weather
  // network call — the common case (group-vocab, month/year precision, no
  // postcode, or too far out) never pays for a fetch.
  const weatherPromise = tripPromise.then((trip) => {
    if (!trip) return null;
    if (trip.date_precision !== "day") return null;
    if (!trip.postcode) return null;
    if (!isWithinForecastWindow(trip.start_date, trip.end_date)) return null;
    return getTripWeather(trip);
  });

  const [
    trip,
    rawLists,
    members,
    subgroups,
    asks,
    meals,
    messages,
    threadReads,
    gearPhotos,
    myPersonKey,
    weather,
  ] = await Promise.all([
    tripPromise,
    getTripLists(supabase, tripId),
    getTripMembers(supabase, tripId),
    getTripSubgroups(supabase, tripId),
    getAsks(supabase, tripId),
    getTripMeals(supabase, tripId),
    // Both of these are plain RLS-filtered selects, so a non-member gets an
    // empty set rather than a raise — which matters, because anything that
    // raises in here rejects the whole Promise.all before `trip: null` can
    // reach the caller's notFound(). That was the 0059 bug.
    getTripMessages(supabase, tripId),
    getMyThreadReads(supabase, tripId),
    getTripGearPhotos(supabase, tripId),
    getMyPersonKey(supabase),
    weatherPromise,
  ]);

  // Cross-member gear photos: no FK between items/item_claims and
  // person_gear (matching is by lowercased/trimmed name everywhere in this
  // codebase already — suggest_gear_for_trip, apply_template_to_list), so
  // resolve here the same way, first assigned-claimant match wins.
  const gearPhotoByMemberAndName = new Map(
    gearPhotos.map((g) => [`${g.trip_member_id}:${g.name_key}`, g]),
  );
  const lists = rawLists.map((list) => ({
    ...list,
    items: list.items.map((item) => {
      if (!item.is_gear) {
        return { ...item, gear_photo_url: null, gear_photo_path: null };
      }
      const nameKey = item.name.trim().toLowerCase();
      const claimant = item.claims.find((c) => c.kind === "assigned");
      const match =
        claimant &&
        gearPhotoByMemberAndName.get(`${claimant.trip_member_id}:${nameKey}`);
      return {
        ...item,
        gear_photo_url: match ? resolveGearPhotoUrl(supabase, match) : null,
        gear_photo_path: match?.photo_path ?? null,
      };
    }),
  }));

  const currentMember = members.find((m) => m.user_id === user.id) ?? null;

  // Dependents (a three-year-old) are on the trip but don't pack, so adding
  // them must not switch on the coordination vocabulary — claims, coverage,
  // "needs someone" — that they can never take part in. Group-ness counts
  // only the people who actually pack a bag.
  const packers = members.filter((m) => !m.is_dependent);

  return {
    supabase,
    user,
    trip,
    lists,
    members,
    packers,
    subgroups,
    asks,
    meals,
    // Grouped once here so the layout's badges, the list rows, the item rows
    // and each open thread all read the same numbers.
    threads: buildThreads(messages, threadReads, currentMember?.id ?? null),
    currentMember,
    myPersonKey,
    isGroupTrip: packers.length > 1,
    weather,
    // Trip vs event bends only the words; compute once here so every tab and
    // the layout share one source (like isGroupTrip). A missing trip falls
    // back to trip vocabulary — the safe, unremarkable default.
    vocab: vocab(trip?.kind ?? "trip", trip?.is_dinner === true),
  };
});
