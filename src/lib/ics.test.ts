import { afterEach, describe, expect, it, vi } from "vitest";
import { buildTripIcs } from "@/lib/ics";

const trip: Parameters<typeof buildTripIcs>[0] = {
  id: "synthetic-calendar-trip",
  name: "Test dinner",
  location: null,
  start_date: "2026-08-10",
  end_date: "2026-08-10",
  start_time: null,
  date_precision: "day",
};

// Inspect the emitted calendar contract, not private date helpers.
function eventDates(calendar: string): string[] {
  return calendar
    .split("\r\n")
    .filter((line) => line.startsWith("DTSTART") || line.startsWith("DTEND"));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("buildTripIcs", () => {
  it.each([
    ["month", "2026-01-30", "2026-01-31", "20260130", "20260201"],
    ["year", "2026-12-30", "2026-12-31", "20261230", "20270101"],
    ["into leap day", "2028-02-27", "2028-02-28", "20280227", "20280229"],
    ["out of leap day", "2028-02-28", "2028-02-29", "20280228", "20280301"],
    ["non-leap February", "2027-02-27", "2027-02-28", "20270227", "20270301"],
  ])(
    "makes the inclusive end exclusive across %s",
    (_boundary, start_date, end_date, expectedStart, expectedEnd) => {
      const calendar = buildTripIcs({ ...trip, start_date, end_date });

      expect(eventDates(calendar)).toEqual([
        `DTSTART;VALUE=DATE:${expectedStart}`,
        `DTEND;VALUE=DATE:${expectedEnd}`,
      ]);
    },
  );

  it.each([
    { missing: "start", start_date: null, end_date: "2026-08-10" },
    { missing: "end", start_date: "2026-08-10", end_date: null },
  ])("uses the remaining date when $missing is missing", ({ start_date, end_date }) => {
    const calendar = buildTripIcs({ ...trip, start_date, end_date });

    expect(eventDates(calendar)).toEqual([
      "DTSTART;VALUE=DATE:20260810",
      "DTEND;VALUE=DATE:20260811",
    ]);
  });

  it("throws when both dates are missing", () => {
    expect(() =>
      buildTripIcs({ ...trip, start_date: null, end_date: null }),
    ).toThrow("trip has no dates to build a calendar event from");
  });

  // Pin the documented floating three-hour placeholder, not an actual duration.
  it.each([
    ["same day", "2026-08-10", "13:15:00", "20260810T131500", "20260810T161500"],
    ["midnight into a new year", "2026-12-31", "22:30:00", "20261231T223000", "20270101T013000"],
    ["midnight into leap day", "2028-02-28", "23:00:00", "20280228T230000", "20280229T020000"],
  ])(
    "emits floating times with a three-hour placeholder: %s",
    (_boundary, date, start_time, expectedStart, expectedEnd) => {
      const calendar = buildTripIcs({
        ...trip,
        start_date: date,
        end_date: date,
        start_time,
      });

      expect(eventDates(calendar)).toEqual([
        `DTSTART:${expectedStart}`,
        `DTEND:${expectedEnd}`,
      ]);
    },
  );

  it("emits DTSTAMP from the fixed current UTC time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-06-15T12:34:56Z"));

    expect(buildTripIcs(trip).split("\r\n")).toContain(
      "DTSTAMP:20300615T123456Z",
    );
  });
});
