import type { ListTemplate } from "@/types/models";

/**
 * "From a real 4-night trip, 9 people, late summer" — built only from
 * whatever provenance a published template actually has. Omits a field
 * rather than guessing when it's missing, the same vague-friendly stance
 * the trip's own date_precision takes. Null when the template was never
 * published (see 0044).
 */
export function templateProvenanceLine(
  template: Pick<
    ListTemplate,
    "published_at" | "trip_headcount" | "trip_nights" | "trip_season" | "trip_location"
  >,
): string | null {
  if (!template.published_at) return null;

  const parts: string[] = [];
  if (template.trip_nights != null && template.trip_nights > 0) {
    parts.push(
      `a real ${template.trip_nights}-night trip`,
    );
  } else {
    parts.push("a real trip");
  }
  if (template.trip_headcount != null) {
    parts.push(
      `${template.trip_headcount} ${template.trip_headcount === 1 ? "person" : "people"}`,
    );
  }
  if (template.trip_season) {
    const season =
      template.trip_season.charAt(0).toUpperCase() + template.trip_season.slice(1);
    parts.push(season.toLowerCase());
  }

  const [first, ...rest] = parts;
  return rest.length > 0 ? `From ${first}, ${rest.join(", ")}` : `From ${first}`;
}
