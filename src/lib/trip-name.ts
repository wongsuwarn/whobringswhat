import type { DatePrecision, TripKind } from "@/types/models";
import { vocab } from "@/lib/vocab";

/**
 * A serviceable trip name out of what someone already told us.
 *
 * Naming a trip is a small blocker at exactly the wrong moment — the week the
 * last one ended, when the whole idea is still "shall we do it again?". If
 * they've said where, what kind, or roughly when, that's enough to call it
 * something, and they can rename it the moment it becomes "Aaron's stag do".
 *
 *   Lake District + camping → "Lake District camping"
 *   Lake District + —       → "Lake District"
 *   —           + camping → "Camping"
 *   —           + —, but Jul 27 → "Trip July 2027"  (or "Event July 2027")
 *
 * The date only makes it into the name when there's nothing else to call the
 * trip — a location or type is already on the header's date line right
 * underneath, so repeating it in the name would just be noise.
 */
export function suggestTripName(input: {
  location?: string | null;
  type?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  precision?: DatePrecision;
  kind?: TripKind;
}): string {
  const head = [input.location?.trim(), input.type?.trim()]
    .filter((part): part is string => Boolean(part))
    .join(" ");

  if (head) return head.charAt(0).toUpperCase() + head.slice(1);

  const when = whenLabel(
    input.start_date ?? input.end_date ?? null,
    input.precision ?? "day",
  );

  // Last-resort fallback names itself after the kind — "Event 2027", not
  // "Trip 2027", for an event.
  const raw = when ? `${vocab(input.kind).Noun} ${when}` : "";
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "";
}

function whenLabel(date: string | null, precision: DatePrecision): string {
  if (!date) return "";
  const [y, m] = date.split("-").map(Number);
  if (!y) return "";
  if (precision === "year") return String(y);
  // Month and exact dates both name the month — see the note above.
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}
