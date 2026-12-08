import type { TripDebriefPreview } from "@/lib/data/trips";
import type { Vocab } from "@/lib/vocab";

/**
 * The recap card's stat line, shared by the debrief page and its OG image so
 * the two never drift — the arithmetic itself already lives once, in
 * preview_trip_debrief (0056); this is just its one presentation.
 * household_count/gear_* only ever appear when is_group — a solo trip must
 * never surface group vocabulary (AGENTS.md).
 */
export function debriefChips(preview: TripDebriefPreview, v: Vocab): string[] {
  const gearAllBack =
    preview.gear_total_count > 0 && preview.gear_returned_count === preview.gear_total_count;

  return [
    preview.nights ? `${preview.nights} night${preview.nights === 1 ? "" : "s"}` : null,
    `${preview.item_count} item${preview.item_count === 1 ? "" : "s"} ${v.packedAdj}`,
    preview.is_group
      ? `${preview.household_count} household${preview.household_count === 1 ? "" : "s"}`
      : null,
    preview.is_group && preview.gear_total_count > 0
      ? gearAllBack
        ? "Everything's home"
        : `${preview.gear_returned_count}/${preview.gear_total_count} gear home`
      : null,
  ].filter((c): c is string => Boolean(c));
}
