import { getTripBundle } from "@/lib/data/bundle";
import { getDinnerRoles, getTripDietaryTags } from "@/lib/data/trips";
import { dinnerSnapshotFromRows } from "@/lib/dinner";
import { toClientState } from "@/lib/store/trip-store";
import { TripStoreProvider } from "@/components/TripStoreProvider";

/**
 * Mounts the trip's read-only client store (see `lib/store/trip-store.ts`)
 * above every route under a trip — not just `(tabs)/layout.tsx`, which is
 * where the live-sync design's captain decision names it. That layout only
 * wraps the four tab pages; `lists/[listId]` is a sibling route outside the
 * `(tabs)` group on purpose (AGENTS.md: "a drill-in with its own back row"),
 * and it's the primary place this phase targets — the item sidebar. Mounting
 * one level higher reaches it without touching that routing decision, and
 * costs nothing extra: `getTripBundle` is wrapped in React's `cache()`, so
 * this call dedupes with the one `(tabs)/layout.tsx` and every page already
 * make.
 *
 * Read-only, no realtime, no schema change — see `TripStoreProvider`.
 */
export default async function TripLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const bundle = await getTripBundle(tripId);
  // No trip (bad id, signed out already redirected upstream): render bare
  // children and let the page's own notFound() raise the 404, same reason
  // (tabs)/layout.tsx does this — notFound() thrown from a layout doesn't
  // reach the boundary.
  if (!bundle.trip) return children;

  const isDinner = bundle.trip.is_dinner === true;
  const dinner = isDinner
    ? dinnerSnapshotFromRows({
        ovenCount: bundle.trip.oven_count ?? null,
        maxHeadcount: bundle.trip.max_headcount ?? null,
        startDate: bundle.trip.start_date,
        startTime: bundle.trip.start_time,
        venue: bundle.trip.venue ?? bundle.trip.location,
        venueNotes: bundle.trip.venue_notes ?? null,
        idea: bundle.trip.idea ?? bundle.trip.name,
        members: bundle.members,
        needs: (await getTripDietaryTags(bundle.supabase, tripId)).map((tag) => ({
          trip_member_id: tag.trip_member_id,
          tag: tag.tag,
        })),
        roles: await getDinnerRoles(bundle.supabase, tripId),
      })
    : null;

  return (
    <TripStoreProvider
      initial={toClientState(tripId, {
        lists: bundle.lists,
        threads: bundle.threads,
        currentMember: bundle.currentMember,
        dinner,
      })}
    >
      {/* The `.dinner` marker scopes the Damson & Linen palette
          (globals.css); every other trip keeps the base look. */}
      {isDinner ? <div className="dinner contents">{children}</div> : children}
    </TripStoreProvider>
  );
}
