import { describe, expect, it } from "vitest";
import { pickHourlyForTime } from "@/lib/weather";

const hourly = {
  times: [
    "2026-08-02T11:00",
    "2026-08-02T12:00",
    "2026-08-02T13:00",
    "2026-08-02T14:00",
    "2026-08-03T13:00",
  ],
  codes: [1, 2, 3, 61, 0],
  temps: [18, 19, 21, 17, 22],
};

describe("pickHourlyForTime", () => {
  it("picks the exact hour when the target lands on one", () => {
    expect(pickHourlyForTime(hourly, "2026-08-02", "13:00:00")).toEqual({
      code: 3,
      temp: 21,
    });
  });

  it("rounds to the nearest hour when the target falls between two", () => {
    expect(pickHourlyForTime(hourly, "2026-08-02", "13:40")).toEqual({
      code: 61,
      temp: 17,
    });
  });

  it("only matches entries on the target date", () => {
    expect(pickHourlyForTime(hourly, "2026-08-03", "13:00")).toEqual({
      code: 0,
      temp: 22,
    });
  });

  it("returns null when the target date isn't in the series", () => {
    expect(pickHourlyForTime(hourly, "2026-08-05", "13:00")).toBeNull();
  });

  it("rounds a fractional temperature", () => {
    const withFraction = {
      times: ["2026-08-02T13:00"],
      codes: [2],
      temps: [19.6],
    };
    expect(pickHourlyForTime(withFraction, "2026-08-02", "13:00")).toEqual({
      code: 2,
      temp: 20,
    });
  });
});
