import type { DatePrecision } from "@/types/models";

/**
 * Trip dates are date-only strings (Postgres `date`). Everything here treats
 * them as civil dates in the viewer's timezone — a trip that starts "2026-07-24"
 * starts on the 24th wherever you are, so we compare against local midnight
 * rather than instants.
 *
 * A trip also carries a `date_precision`, because "next July" and
 * "Fri 24 – Mon 27 Jul" are different claims. The stored span is always real
 * (a July trip spans the 1st to the 31st), so ordering and past/upcoming keep
 * working; precision only governs how we render it and how confidently we
 * count down.
 */

function parseLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function todayLocal(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from today until the date; negative if it's past. */
export function daysUntil(dateStr: string): number {
  return Math.round((parseLocal(dateStr).getTime() - todayLocal().getTime()) / DAY_MS);
}

export type TripPhase = "undated" | "upcoming" | "current" | "past";

export function tripPhase(
  start: string | null,
  end: string | null,
  precision: DatePrecision = "day",
): TripPhase {
  if (!start && !end) return "undated";
  const from = start ?? end!;
  const to = end ?? start!;

  // A whole month or year is never "happening now" — nobody is on a
  // year-long camping trip. It stays upcoming until the window has passed,
  // at which point it's history like any other.
  if (precision !== "day") {
    return daysUntil(to) >= 0 ? "upcoming" : "past";
  }

  if (daysUntil(from) > 0) return "upcoming";
  if (daysUntil(to) >= 0) return "current";
  return "past";
}

function fmt(date: Date, withMonth: boolean): string {
  return date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    ...(withMonth ? { month: "short" } : {}),
  });
}

/** "Fri 24 – Mon 27 Jul", "July 2027", "2027", or null when undated. */
export function formatTripDates(
  start: string | null,
  end: string | null,
  precision: DatePrecision = "day",
): string | null {
  if (!start && !end) return null;
  const anchor = parseLocal((start ?? end)!);

  if (precision === "year") {
    return String(anchor.getFullYear());
  }
  if (precision === "month") {
    return anchor.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
    });
  }

  if (start && end && start !== end) {
    const s = parseLocal(start);
    const e = parseLocal(end);
    const sameMonth =
      s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear();
    return `${fmt(s, !sameMonth)} – ${fmt(e, true)}`;
  }
  return fmt(anchor, true);
}

/**
 * The same span `formatTripDates` renders, split into the three pieces a
 * date panel sets at different sizes: the long weekday, the day of the
 * month, and the rest of the span.
 *
 * It states nothing `formatTripDates` doesn't. Only an exact (`day`
 * precision) date earns a weekday and a numeral — a month or a year has no
 * single day to enlarge, so both collapse to `detail` alone and the panel
 * renders as one line. `detail` for a span is the whole existing range
 * string, so a multi-day trip still says where it ends rather than implying
 * it is one day long.
 */
export function focalDateParts(
  start: string | null,
  end: string | null,
  precision: DatePrecision = "day",
): { weekday: string | null; day: string | null; detail: string | null } {
  const blank = { weekday: null, day: null, detail: null };
  if (!start && !end) return blank;

  if (precision !== "day") {
    return { ...blank, detail: formatTripDates(start, end, precision) };
  }

  const from = (start ?? end)!;
  const to = end ?? start!;
  const anchor = parseLocal(from);
  return {
    weekday: anchor.toLocaleDateString("en-GB", { weekday: "long" }),
    day: String(anchor.getDate()),
    detail:
      from === to
        ? anchor.toLocaleDateString("en-GB", { month: "long" })
        : formatTripDates(start, end, precision),
  };
}

/**
 * The urgency phrase: "in 4 days", "today", "happening now", "ended".
 *
 * Deliberately vaguer when the dates are: counting days to a trip whose dates
 * nobody has picked would be inventing precision the trip doesn't have.
 */
export function leaveLabel(
  start: string | null,
  end: string | null,
  precision: DatePrecision = "day",
): string | null {
  const phase = tripPhase(start, end, precision);
  if (phase === "undated") return null;
  if (phase === "past") return "ended";
  if (phase === "current") return "happening now";

  if (precision !== "day") {
    const target = start ?? end!;
    const months = monthsUntil(target);
    if (months <= 0) return "this month";
    if (months === 1) return "next month";
    if (months < 12) return `in ${months} months`;

    // Past 12 months, count calendar years rather than dividing months by
    // 12 — the trip's target year, compared to this one, is what "next
    // year" actually means in English. A trip in Jan 2028 is two calendar
    // years out from Jul 2026 (18 months), not "next year" (2027).
    const yearsAway = parseLocal(target).getFullYear() - todayLocal().getFullYear();
    if (yearsAway <= 1) return "next year";
    return `in ${yearsAway} years`;
  }

  const days = daysUntil(start ?? end!);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/**
 * The reverse of leaveLabel's urgency phrase, for a date already in the
 * past: "yesterday", "3 weeks ago", "8 months ago", "2 years ago". Used to
 * surface how stale a gear item's last outing is, without inventing a new
 * "freshness" concept beyond the trip date already on the row.
 */
export function timeAgoLabel(dateStr: string): string {
  const days = -daysUntil(dateStr);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 31) {
    const weeks = Math.floor(days / 7);
    return weeks === 1 ? "a week ago" : `${weeks} weeks ago`;
  }

  const target = parseLocal(dateStr);
  const now = todayLocal();
  const months =
    (now.getFullYear() - target.getFullYear()) * 12 + (now.getMonth() - target.getMonth());
  if (months < 12) return months === 1 ? "a month ago" : `${months} months ago`;

  const yearsAgo = now.getFullYear() - target.getFullYear();
  return yearsAgo === 1 ? "a year ago" : `${yearsAgo} years ago`;
}

/** Whole calendar months between now and a date. */
function monthsUntil(dateStr: string): number {
  const target = parseLocal(dateStr);
  const now = todayLocal();
  return (
    (target.getFullYear() - now.getFullYear()) * 12 +
    (target.getMonth() - now.getMonth())
  );
}

/** True when the trip's dates are still a rough intention. */
export function datesAreProvisional(precision: DatePrecision): boolean {
  return precision !== "day";
}

/**
 * True when a trip's window is close enough to be worth forecasting: it
 * hasn't fully ended, and it starts within two weeks. Checked against both
 * ends so a trip already underway (started yesterday, ends in 3 days) still
 * qualifies, not just ones that haven't started yet.
 */
export function isWithinForecastWindow(
  start: string | null,
  end: string | null,
): boolean {
  if (!start) return false;
  const to = end ?? start;
  if (daysUntil(to) < 0) return false;
  return daysUntil(start) <= 14;
}

/**
 * A civil `time` ("13:00:00") as a plain British clock time: "1pm", "1:30pm",
 * "12pm" (noon), "12am" (midnight). Null in, null out.
 */
export function formatTimeOfDay(time: string | null): string | null {
  if (!time) return null;
  const [hStr, mStr] = time.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h)) return null;
  const period = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")}${period}` : `${h12}${period}`;
}

/**
 * When a message was posted: "2:14pm", "Yesterday 9:03am", "Tue 24 Jul".
 *
 * Deliberately NOT "2 minutes ago". This renders on the server, so a decaying
 * label is stale the instant it's sent and would drift further every second
 * the page stays open — which is why nothing in this app renders one today.
 * These forms stay true however long you leave the tab up.
 *
 * Takes a full `timestamptz`, unlike timeAgoLabel's date-only string, and
 * shows it in the viewer's own timezone — the message arrived at whatever
 * o'clock it was where they were standing.
 */
export function messageTimeLabel(timestamp: string): string {
  const at = new Date(timestamp);
  if (Number.isNaN(at.getTime())) return "";

  const clock = at
    .toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true })
    .replace(/\s/g, "")
    .toLowerCase();

  const day = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  const days = Math.round((todayLocal().getTime() - day.getTime()) / DAY_MS);

  if (days <= 0) return clock;
  if (days === 1) return `Yesterday ${clock}`;
  if (days < 7) {
    return `${at.toLocaleDateString("en-GB", { weekday: "short" })} ${clock}`;
  }
  return fmt(day, true);
}

/**
 * True when the whole thing happens on a single day — an exact date with no
 * span. This is what collapses the night-before / departure-morning framing
 * (a picnic isn't packed the night before), and it's deliberately *separate*
 * from trip-vs-event: a day hike is a single-day trip and collapses too. A
 * null end (only a start picked) still reads as one day.
 */
export function isSingleDay(t: {
  start_date: string | null;
  end_date: string | null;
  date_precision: DatePrecision;
}): boolean {
  if (t.date_precision !== "day") return false;
  const from = t.start_date ?? t.end_date;
  const to = t.end_date ?? t.start_date;
  return Boolean(from) && from === to;
}

/**
 * Turns whatever the "when?" control produced into a real stored span plus
 * the precision that produced it. Month and year become the first and last
 * day of the period, so the trip sorts and expires like any other.
 */
export function normaliseTripDates(input: {
  precision: string | null;
  start?: string | null;
  end?: string | null;
  /** From <input type="month">, e.g. "2027-07". */
  month?: string | null;
  /** From the year field, e.g. "2027". */
  year?: string | null;
}): { precision: DatePrecision; start_date: string | null; end_date: string | null } {
  const precision: DatePrecision =
    input.precision === "month" || input.precision === "year"
      ? input.precision
      : "day";

  if (precision === "month") {
    const raw = (input.month ?? "").trim();
    const m = /^(\d{4})-(\d{2})$/.exec(raw);
    if (!m) return { precision: "day", start_date: null, end_date: null };
    const year = Number(m[1]);
    const month = Number(m[2]);
    const last = new Date(year, month, 0).getDate();
    return {
      precision,
      start_date: `${m[1]}-${m[2]}-01`,
      end_date: `${m[1]}-${m[2]}-${String(last).padStart(2, "0")}`,
    };
  }

  if (precision === "year") {
    const raw = (input.year ?? "").trim();
    if (!/^\d{4}$/.test(raw)) {
      return { precision: "day", start_date: null, end_date: null };
    }
    return { precision, start_date: `${raw}-01-01`, end_date: `${raw}-12-31` };
  }

  return {
    precision: "day",
    start_date: (input.start ?? "").trim() || null,
    end_date: (input.end ?? "").trim() || null,
  };
}
