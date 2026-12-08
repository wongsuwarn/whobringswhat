import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getNextTimeNotes,
  getTrip,
  getTripDietaryTags,
  getTripLists,
  getTripMeals,
  getTripMembers,
  getTripSubgroups,
} from "@/lib/data/trips";
import { getAsks } from "@/lib/data/asks";
import { getTripMessages } from "@/lib/data/messages";

/**
 * "Exporting your trips" from /trust, made real: a plain download, not a
 * support-ticket promise. GET rather than a server action so it's a link a
 * browser can just follow — no JS, no form, works the same as any other
 * file download.
 *
 * No RPC needed: every query here already goes through the request-scoped,
 * cookie-authenticated client, so RLS (not application code) is what decides
 * whether you see this trip — getTrip returns null for a non-member and this
 * 404s, same as any other trip page would.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ tripId: string }> },
) {
  const { tripId } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "not authenticated" }, { status: 401 });
  }

  const trip = await getTrip(supabase, tripId);
  if (!trip) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const [
    lists,
    members,
    subgroups,
    meals,
    nextTimeNotes,
    dietaryTags,
    asks,
    messages,
  ] = await Promise.all([
    getTripLists(supabase, tripId),
    getTripMembers(supabase, tripId),
    getTripSubgroups(supabase, tripId),
    getTripMeals(supabase, tripId),
    getNextTimeNotes(supabase, tripId),
    getTripDietaryTags(supabase, tripId),
    // Asks were missed when this route was written; messages would have been
    // the same omission. "Take your stuff with you" has to mean all of it.
    getAsks(supabase, tripId),
    getTripMessages(supabase, tripId),
  ]);

  const body = JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      trip,
      subgroups,
      members,
      lists,
      meals,
      next_time_notes: nextTimeNotes,
      dietary_tags: dietaryTags,
      asks,
      messages,
    },
    null,
    2,
  );

  const filename = `${trip.name.replace(/[^\w\- ]+/g, "").trim() || "trip"}.json`;

  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
