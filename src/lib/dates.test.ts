import { describe, expect, it } from "vitest";
import {
  datesAreProvisional,
  focalDateParts,
  formatTripDates,
  tripPhase,
} from "@/lib/dates";

function isoDaysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

describe("tripPhase", () => {
  it("is undated with no dates at all", () => {
    expect(tripPhase(null, null)).toBe("undated");
  });

  it("is upcoming when the start is in the future", () => {
    expect(tripPhase(isoDaysFromNow(5), isoDaysFromNow(8))).toBe("upcoming");
  });

  it("is current while today falls within the span", () => {
    expect(tripPhase(isoDaysFromNow(-1), isoDaysFromNow(2))).toBe("current");
  });

  it("is past once the end date has gone by", () => {
    expect(tripPhase(isoDaysFromNow(-10), isoDaysFromNow(-2))).toBe("past");
  });

  it("never reports a month/year-precision trip as current", () => {
    // A whole month or year is never "happening now" — see dates.ts.
    expect(tripPhase(isoDaysFromNow(-1), isoDaysFromNow(2), "month")).toBe(
      "upcoming",
    );
    expect(tripPhase(isoDaysFromNow(-10), isoDaysFromNow(-2), "year")).toBe(
      "past",
    );
  });
});

describe("datesAreProvisional", () => {
  it("is false for day precision", () => {
    expect(datesAreProvisional("day")).toBe(false);
  });

  it("is true for month and year precision", () => {
    expect(datesAreProvisional("month")).toBe(true);
    expect(datesAreProvisional("year")).toBe(true);
  });
});

describe("focalDateParts", () => {
  it("splits an exact single day into weekday, numeral and month", () => {
    expect(focalDateParts("2026-08-18", "2026-08-18")).toEqual({
      weekday: "Tuesday",
      day: "18",
      detail: "August",
    });
  });

  it("treats a start with no end as that single day", () => {
    expect(focalDateParts("2026-08-18", null)).toEqual({
      weekday: "Tuesday",
      day: "18",
      detail: "August",
    });
  });

  it("keeps the whole range as the detail for a multi-day span", () => {
    // The numeral is the start; the detail must still say where it ends,
    // so a four-night trip never reads as a single day.
    expect(focalDateParts("2026-08-25", "2026-08-28")).toEqual({
      weekday: "Tuesday",
      day: "25",
      detail: formatTripDates("2026-08-25", "2026-08-28"),
    });
  });

  it("enlarges nothing for a month- or year-precision trip", () => {
    expect(focalDateParts("2027-07-01", "2027-07-31", "month")).toEqual({
      weekday: null,
      day: null,
      detail: "July 2027",
    });
    expect(focalDateParts("2027-01-01", "2027-12-31", "year")).toEqual({
      weekday: null,
      day: null,
      detail: "2027",
    });
  });

  it("says nothing at all when the gathering is undated", () => {
    expect(focalDateParts(null, null)).toEqual({
      weekday: null,
      day: null,
      detail: null,
    });
  });
});
