import type { Trip } from "@/types/models";

/**
 * The Trips & events index's ordering, extracted out of `src/app/page.tsx` so
 * the one thing the "Next up" composition rests on is a pure, tested contract
 * rather than an inline `[0]`.
 *
 * The rule is deliberately the *existing* one, unchanged: nearest start date
 * first, undated last, and a sample never outranks a real gathering. There is
 * no new ranking, no recency weighting and no urgency score — "next up" means
 * exactly "first in the order this page already used", so a gathering that is
 * happening now leads because it started before the ones that haven't, not
 * because anything special-cases it.
 */

/** The only fields ordering looks at. */
export interface OrderableGathering {
  trip: Pick<Trip, "start_date" | "is_demo">;
}

/**
 * Undated sorts last: `null` becomes "9999", which every real ISO date
 * compares below. A trip whose dates nobody has picked is a real plan, so it
 * stays in the list — it just can't claim a place in the calendar.
 */
function byStart(a: OrderableGathering, b: OrderableGathering): number {
  return (a.trip.start_date ?? "9999").localeCompare(b.trip.start_date ?? "9999");
}

/**
 * Upcoming/current gatherings in the order the page shows them: by start
 * date, then samples after real ones.
 *
 * The two passes rely on `Array.prototype.sort` being stable (guaranteed
 * since ES2019), so the start-date order survives inside each of the two
 * demo/real groups.
 */
export function sortActiveGatherings<T extends OrderableGathering>(
  active: readonly T[],
): T[] {
  return [...active]
    .sort(byStart)
    .sort((a, b) => Number(a.trip.is_demo) - Number(b.trip.is_demo));
}

/** Finished gatherings, most recently ended first. */
export function sortPastGatherings<T extends OrderableGathering>(
  past: readonly T[],
): T[] {
  return [...past].sort(byStart).reverse();
}

/**
 * The page's "Next up" split: the first gathering in the order above becomes
 * the focal one, everything after it returns as the lighter "After that"
 * list. Nothing is hidden or reordered — this is only where the page changes
 * how loudly it draws the same rows.
 */
export function splitNextUp<T>(ordered: readonly T[]): {
  focal: T | null;
  rest: T[];
} {
  if (ordered.length === 0) return { focal: null, rest: [] };
  return { focal: ordered[0], rest: ordered.slice(1) };
}
