import { describe, expect, it } from "vitest";
import {
  sortActiveGatherings,
  sortPastGatherings,
  splitNextUp,
} from "./dashboard";

/** Minimal orderable stand-in — ordering only ever reads these two fields. */
function g(name: string, start_date: string | null, is_demo = false) {
  return { name, trip: { start_date, is_demo } };
}
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe("sortActiveGatherings", () => {
  it("puts the nearest start date first", () => {
    const out = sortActiveGatherings([
      g("later", "2026-09-01"),
      g("sooner", "2026-08-18"),
      g("middle", "2026-08-25"),
    ]);
    expect(names(out)).toEqual(["sooner", "middle", "later"]);
  });

  it("leads with a gathering already underway, by start date alone", () => {
    // No special case for "happening now": a trip that started yesterday
    // simply has an earlier start date than one that starts next week.
    const out = sortActiveGatherings([
      g("next week", "2026-08-18"),
      g("underway", "2026-08-02"),
    ]);
    expect(names(out)).toEqual(["underway", "next week"]);
  });

  it("sorts undated gatherings last without dropping them", () => {
    const out = sortActiveGatherings([
      g("undated", null),
      g("dated", "2026-12-31"),
    ]);
    expect(names(out)).toEqual(["dated", "undated"]);
    expect(out).toHaveLength(2);
  });

  it("never lets a sample outrank a real gathering, however soon it is", () => {
    const out = sortActiveGatherings([
      g("real, far off", "2027-06-01"),
      g("sample, tomorrow", "2026-08-05", true),
    ]);
    expect(names(out)).toEqual(["real, far off", "sample, tomorrow"]);
  });

  it("keeps start order within the samples and within the real ones", () => {
    const out = sortActiveGatherings([
      g("sample later", "2026-10-01", true),
      g("real later", "2026-09-01"),
      g("sample sooner", "2026-08-20", true),
      g("real sooner", "2026-08-10"),
    ]);
    expect(names(out)).toEqual([
      "real sooner",
      "real later",
      "sample sooner",
      "sample later",
    ]);
  });

  it("does not mutate its input", () => {
    const input = [g("b", "2026-09-01"), g("a", "2026-08-01")];
    sortActiveGatherings(input);
    expect(names(input)).toEqual(["b", "a"]);
  });
});

describe("sortPastGatherings", () => {
  it("puts the most recent first", () => {
    const out = sortPastGatherings([
      g("older", "2025-01-01"),
      g("newer", "2026-01-01"),
    ]);
    expect(names(out)).toEqual(["newer", "older"]);
  });
});

describe("splitNextUp", () => {
  it("makes the first gathering focal and returns the rest in order", () => {
    const { focal, rest } = splitNextUp([g("a", "1"), g("b", "2"), g("c", "3")]);
    expect(focal?.name).toBe("a");
    expect(names(rest)).toEqual(["b", "c"]);
  });

  it("gives a single gathering no 'after that' remainder", () => {
    const { focal, rest } = splitNextUp([g("only", "1")]);
    expect(focal?.name).toBe("only");
    expect(rest).toEqual([]);
  });

  it("returns no focal for an empty list", () => {
    expect(splitNextUp([])).toEqual({ focal: null, rest: [] });
  });

  it("hides nothing — focal plus rest is the whole input", () => {
    const rows = [g("a", "1"), g("b", "2"), g("c", "3"), g("d", null)];
    const { focal, rest } = splitNextUp(rows);
    expect([focal, ...rest]).toEqual(rows);
  });
});
