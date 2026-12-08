import { describe, expect, it } from "vitest";
import { suggestTripName } from "@/lib/trip-name";

describe("suggestTripName", () => {
  it("joins location and type", () => {
    expect(suggestTripName({ location: "Lake District", type: "camping" })).toBe(
      "Lake District camping",
    );
  });

  it("falls back to location alone", () => {
    expect(suggestTripName({ location: "Lake District" })).toBe("Lake District");
  });

  it("falls back to type alone, capitalised", () => {
    expect(suggestTripName({ type: "camping" })).toBe("Camping");
  });

  it("falls back to kind + date when neither location nor type is given", () => {
    expect(
      suggestTripName({
        start_date: "2027-07-01",
        precision: "month",
        kind: "trip",
      }),
    ).toBe("Trip July 2027");
    expect(
      suggestTripName({
        start_date: "2027-07-01",
        precision: "month",
        kind: "event",
      }),
    ).toBe("Event July 2027");
  });

  it("uses just the year at year precision", () => {
    expect(
      suggestTripName({ start_date: "2027-01-01", precision: "year", kind: "trip" }),
    ).toBe("Trip 2027");
  });

  it("returns empty string with nothing to go on", () => {
    expect(suggestTripName({})).toBe("");
  });
});
