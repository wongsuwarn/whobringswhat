/**
 * A minimal RFC 5545 .ics builder for a single VEVENT — the "add to
 * calendar" retention hook. No date library in the project (see
 * src/lib/dates.ts's header comment) and none needed here: trip dates are
 * already stored as real `date` strings for every precision level, so an
 * all-day VEVENT is just the string with dashes stripped. The one case that
 * needs real date arithmetic is bumping the exclusive DTEND a day past the
 * stored (inclusive) end_date.
 *
 * No timezone is stored on `trips` at all, so a single-day event with a
 * `start_time` gets a floating-time DTSTART/DTEND (no TZID) — it can render
 * subtly wrong across timezones, which the app has no data to prevent. The
 * project doesn't store an end time either; a 3-hour block is a placeholder
 * duration, not a claim about how long the gathering actually runs.
 */

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** "2026-08-10" -> "20260810" */
function toIcsDate(dateStr: string): string {
  return dateStr.replaceAll("-", "");
}

/** "2026-08-10" -> "20260811" (the day after, for an exclusive all-day DTEND). */
function toIcsDateExclusiveEnd(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const next = new Date(y, m - 1, d + 1);
  return `${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`;
}

/** "13:00:00" + "2026-08-10" -> "20260810T130000" (floating, no TZID). */
function toIcsDateTime(dateStr: string, timeStr: string): string {
  const [h, min, s] = timeStr.split(":");
  return `${toIcsDate(dateStr)}T${pad(Number(h))}${pad(Number(min))}${pad(Number(s ?? "0"))}00`.slice(
    0,
    15,
  );
}

/** Adds a fixed duration in hours to a "HH:MM:SS" time, wrapping past midnight. */
function addHours(timeStr: string, hours: number): { dayOffset: number; time: string } {
  const [h, m] = timeStr.split(":").map(Number);
  const totalMinutes = h * 60 + m + hours * 60;
  const dayOffset = Math.floor(totalMinutes / (24 * 60));
  const minutesOfDay = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  return {
    dayOffset,
    time: `${pad(Math.floor(minutesOfDay / 60))}:${pad(minutesOfDay % 60)}:00`,
  };
}

/** RFC 5545 line folding: split at 75 octets, continuation lines start with a space. */
function foldLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let rest = line;
  let first = true;
  while (rest.length > 0) {
    const limit = first ? 75 : 74;
    let chunk = rest.slice(0, limit);
    while (new TextEncoder().encode(chunk).length > limit) {
      chunk = chunk.slice(0, -1);
    }
    out.push((first ? "" : " ") + chunk);
    rest = rest.slice(chunk.length);
    first = false;
  }
  return out.join("\r\n");
}

function escapeText(text: string): string {
  return text.replace(/([\\,;])/g, "\\$1").replace(/\n/g, "\\n");
}

/** UTC "stamp" form required by DTSTAMP: e.g. "20260810T130000Z". */
function icsUtcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

const DURATION_HOURS_WHEN_UNKNOWN = 3;

export function buildTripIcs(trip: {
  id: string;
  name: string;
  location: string | null;
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  date_precision: "day" | "month" | "year";
}): string {
  const start = trip.start_date ?? trip.end_date;
  const end = trip.end_date ?? trip.start_date;
  if (!start || !end) {
    throw new Error("trip has no dates to build a calendar event from");
  }

  const isSingleDay = trip.date_precision === "day" && start === end;
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//We Pack Together//trip calendar//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:trip-${trip.id}@wepacktogether.com`,
    `DTSTAMP:${icsUtcStamp(new Date())}`,
    `SUMMARY:${escapeText(trip.name)}`,
  ];

  if (trip.location) {
    lines.push(`LOCATION:${escapeText(trip.location)}`);
  }

  if (isSingleDay && trip.start_time) {
    const dtStart = toIcsDateTime(start, trip.start_time);
    const { dayOffset, time: endTime } = addHours(
      trip.start_time,
      DURATION_HOURS_WHEN_UNKNOWN,
    );
    const [y, m, d] = start.split("-").map(Number);
    const endDate = new Date(y, m - 1, d + dayOffset);
    const endDateStr = `${endDate.getFullYear()}-${pad(endDate.getMonth() + 1)}-${pad(endDate.getDate())}`;
    lines.push(`DTSTART:${dtStart}`);
    lines.push(`DTEND:${toIcsDateTime(endDateStr, endTime)}`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${toIcsDate(start)}`);
    lines.push(`DTEND;VALUE=DATE:${toIcsDateExclusiveEnd(end)}`);
  }

  lines.push("END:VEVENT", "END:VCALENDAR");

  return lines.map(foldLine).join("\r\n") + "\r\n";
}
