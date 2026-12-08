import { describe, expect, it } from "vitest";
import type { TripPreview, TripPreviewItem } from "@/lib/data/trips";
import {
  joinActivationSections,
  previewItemCount,
  representativePreviewItems,
} from "@/lib/join-preview";

function item(id: string, hasGap: boolean): TripPreviewItem {
  return {
    id,
    name: id,
    category: "Food",
    needed: 1,
    committed: hasGap ? 0 : 1,
    status: hasGap ? "unclaimed" : "claimed",
    has_gap: hasGap,
  };
}

function preview(items: TripPreviewItem[]): TripPreview {
  return {
    id: "trip-1",
    name: "Picnic",
    type: null,
    kind: "event",
    location: "The park",
    start_date: "2026-08-22",
    end_date: "2026-08-22",
    start_time: "13:00",
    date_precision: "day",
    members: [],
    lists: [{ id: "list-1", name: "Bring", gap_count: 4, items }],
  };
}

describe("authenticated invite activation order", () => {
  it("puts identity before the inventory preview once signed in", () => {
    expect(joinActivationSections(true)).toEqual(["identity", "preview"]);
  });

  it("keeps the signed-out preview after the card's authentication actions", () => {
    expect(joinActivationSections(false)).toEqual(["preview"]);
  });
});

describe("representative invite preview", () => {
  it("shows only three representative gaps before the full disclosure", () => {
    const trip = preview([
      item("covered", false),
      item("gap-1", true),
      item("gap-2", true),
      item("gap-3", true),
      item("gap-4", true),
    ]);
    expect(
      representativePreviewItems(trip).map(({ item: row }) => row.id),
    ).toEqual(["gap-1", "gap-2", "gap-3"]);
    expect(previewItemCount(trip)).toBe(5);
  });

  it("falls back to three ordinary items when nothing is open", () => {
    const trip = preview([
      item("one", false),
      item("two", false),
      item("three", false),
      item("four", false),
    ]);
    expect(representativePreviewItems(trip)).toHaveLength(3);
  });
});
