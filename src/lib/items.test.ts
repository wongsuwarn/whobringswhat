import { describe, expect, it } from "vitest";
import {
  formatChangeAttribution,
  groupItemsByCategory,
  groupItemsByPerson,
  isFoodCategory,
  isFullyCovered,
  isNotableChangeAttribution,
  itemHasGap,
  itemProgress,
  listStats,
  resolveAddItemQuantity,
  shortDisplayName,
  unsetQuantityTally,
} from "@/lib/items";
import { makeClaim, makeItem, makeMember } from "@/lib/test-helpers";

describe("isFoodCategory", () => {
  it("matches a category of exactly 'Food', case-insensitively", () => {
    expect(isFoodCategory("Food")).toBe(true);
    expect(isFoodCategory("food")).toBe(true);
    expect(isFoodCategory("FOOD")).toBe(true);
    expect(isFoodCategory("  Food  ")).toBe(true);
  });

  it("does not fuzzy-match a related but different category", () => {
    expect(isFoodCategory("Foods")).toBe(false);
    expect(isFoodCategory("Snacks")).toBe(false);
    expect(isFoodCategory("Kitchen")).toBe(false);
  });

  it("handles null/empty category", () => {
    expect(isFoodCategory(null)).toBe(false);
    expect(isFoodCategory("")).toBe(false);
  });
});

describe("shortDisplayName", () => {
  it("returns a single-word name unchanged", () => {
    expect(shortDisplayName("N.")).toBe("N.");
  });

  it("shortens a two-word name to First L.", () => {
    expect(shortDisplayName("Sophie Callahan")).toBe("Sophie C.");
  });

  it("shortens a three-plus-word name using the first name and the last word's initial", () => {
    expect(shortDisplayName("Mary Jane Watson")).toBe("Mary W.");
  });

  it("returns an empty string unchanged", () => {
    expect(shortDisplayName("")).toBe("");
  });
});

describe("itemProgress", () => {
  it("counts assigned claims as committed and offers separately", () => {
    const item = makeItem({
      quantity_needed: 3,
      claims: [
        makeClaim({ kind: "assigned", quantity_claimed: 2 }),
        makeClaim({ kind: "offer", quantity_claimed: 5 }),
      ],
    });
    expect(itemProgress(item)).toEqual({ committed: 2, offered: 5, needed: 3 });
  });

  it("reports zero committed/offered with no claims", () => {
    const item = makeItem({ quantity_needed: 2 });
    expect(itemProgress(item)).toEqual({ committed: 0, offered: 0, needed: 2 });
  });

  it("sums multiple commitments toward the same item", () => {
    const item = makeItem({
      quantity_needed: 4,
      claims: [
        makeClaim({ trip_member_id: "m1", quantity_claimed: 2 }),
        makeClaim({ trip_member_id: "m2", quantity_claimed: 2 }),
      ],
    });
    expect(itemProgress(item).committed).toBe(4);
  });
});

describe("itemProgress / itemHasGap — provisional claims (clone_trip carry-over)", () => {
  it("excludes a provisional claim's quantity from committed", () => {
    const item = makeItem({
      quantity_needed: 2,
      claims: [makeClaim({ kind: "assigned", quantity_claimed: 2, provisional: true })],
    });
    expect(itemProgress(item).committed).toBe(0);
  });

  it("still reads as an open gap while only a provisional claim exists", () => {
    const item = makeItem({
      quantity_needed: 2,
      claims: [makeClaim({ kind: "assigned", quantity_claimed: 2, provisional: true })],
    });
    expect(itemHasGap(item)).toBe(true);
    expect(isFullyCovered(item)).toBe(false);
  });

  it("counts normally once the same claim is no longer provisional", () => {
    const item = makeItem({
      quantity_needed: 2,
      claims: [makeClaim({ kind: "assigned", quantity_claimed: 2, provisional: false })],
    });
    expect(itemProgress(item).committed).toBe(2);
    expect(itemHasGap(item)).toBe(false);
    expect(isFullyCovered(item)).toBe(true);
  });

  it("a confirmed commitment alongside a still-provisional one only counts the confirmed quantity", () => {
    const item = makeItem({
      quantity_needed: 4,
      claims: [
        makeClaim({ trip_member_id: "sophie", quantity_claimed: 2, provisional: false }),
        makeClaim({ trip_member_id: "callum", quantity_claimed: 2, provisional: true }),
      ],
    });
    expect(itemProgress(item).committed).toBe(2);
    expect(itemHasGap(item)).toBe(true);
  });

  it("an unset-quantity item stays an open gap with only a provisional claim (Picnic-blanket case)", () => {
    const item = makeItem({
      quantity_needed: null,
      claims: [makeClaim({ kind: "assigned", quantity_claimed: 1, provisional: true })],
    });
    expect(itemHasGap(item)).toBe(true);
  });
});

describe("resolveAddItemQuantity — Memorial Park picnic case", () => {
  it("routes an unassigned quantity to quantity_needed, a real group target", () => {
    expect(resolveAddItemQuantity(false, 2)).toEqual({
      quantityNeeded: 2,
      claimQuantity: null,
    });
  });

  it("routes an assigned quantity to the claim, leaving quantity_needed unset", () => {
    expect(resolveAddItemQuantity(true, 2)).toEqual({
      quantityNeeded: null,
      claimQuantity: 2,
    });
  });

  it("never sets both a group target and a claim quantity at once", () => {
    for (const assigned of [true, false]) {
      const { quantityNeeded, claimQuantity } = resolveAddItemQuantity(assigned, 3);
      expect(quantityNeeded === null || claimQuantity === null).toBe(true);
    }
  });
});

describe("itemHasGap / isFullyCovered — unset quantity (Picnic-blanket case)", () => {
  it("is a gap with zero commitments, same as a numeric item with none yet", () => {
    const item = makeItem({ quantity_needed: null, claims: [] });
    expect(itemHasGap(item)).toBe(true);
    expect(isFullyCovered(item)).toBe(false);
  });

  it("stops being a gap the moment a single commitment lands, no target to reach", () => {
    const item = makeItem({
      quantity_needed: null,
      claims: [makeClaim({ kind: "assigned", quantity_claimed: 1 })],
    });
    expect(itemHasGap(item)).toBe(false);
    expect(isFullyCovered(item)).toBe(true);
  });

  it("keeps counting further commitments — the group sees the tally grow", () => {
    const item = makeItem({
      quantity_needed: null,
      claims: [
        makeClaim({ trip_member_id: "sophie", quantity_claimed: 1 }),
        makeClaim({ trip_member_id: "callum", quantity_claimed: 1 }),
      ],
    });
    expect(itemProgress(item).committed).toBe(2);
    expect(itemHasGap(item)).toBe(false);
  });

  it("an offer alone never closes an unset-quantity gap", () => {
    const item = makeItem({
      quantity_needed: null,
      claims: [makeClaim({ kind: "offer", quantity_claimed: 1 })],
    });
    expect(itemHasGap(item)).toBe(true);
  });

  it("a packed unset-quantity item is never a gap regardless of claims", () => {
    const item = makeItem({ quantity_needed: null, status: "packed", claims: [] });
    expect(itemHasGap(item)).toBe(false);
  });

  it("leaves numeric-quantity behavior unchanged (regression)", () => {
    const short = makeItem({
      quantity_needed: 3,
      claims: [makeClaim({ quantity_claimed: 1 })],
    });
    expect(itemHasGap(short)).toBe(true);
    expect(isFullyCovered(short)).toBe(false);

    const met = makeItem({
      quantity_needed: 3,
      claims: [makeClaim({ quantity_claimed: 3 })],
    });
    expect(itemHasGap(met)).toBe(false);
    expect(isFullyCovered(met)).toBe(true);

    // Overcommit is allowed, never flagged as a problem by either function.
    const over = makeItem({
      quantity_needed: 3,
      claims: [makeClaim({ quantity_claimed: 5 })],
    });
    expect(itemHasGap(over)).toBe(false);
    expect(isFullyCovered(over)).toBe(true);
  });
});

describe("itemHasGap — packed-but-partial (captain decision 2026-08-02, F-12)", () => {
  it("a packed item with a partial commitment stays an open gap for the remainder", () => {
    const item = makeItem({
      quantity_needed: 4,
      status: "packed",
      claims: [makeClaim({ quantity_claimed: 2 })],
    });
    expect(itemHasGap(item)).toBe(true);
    expect(isFullyCovered(item)).toBe(false);
  });

  it("a packed, fully-committed item still closes as before", () => {
    const item = makeItem({
      quantity_needed: 4,
      status: "packed",
      claims: [makeClaim({ quantity_claimed: 4 })],
    });
    expect(itemHasGap(item)).toBe(false);
    expect(isFullyCovered(item)).toBe(true);
  });

  it("a packed, over-committed item still closes as before", () => {
    const item = makeItem({
      quantity_needed: 4,
      status: "packed",
      claims: [makeClaim({ quantity_claimed: 5 })],
    });
    expect(itemHasGap(item)).toBe(false);
  });

  it("an unset-quantity packed item is unaffected by the carve-out — still never a gap", () => {
    const noClaims = makeItem({ quantity_needed: null, status: "packed", claims: [] });
    expect(itemHasGap(noClaims)).toBe(false);

    const withClaims = makeItem({
      quantity_needed: null,
      status: "packed",
      claims: [makeClaim({ quantity_claimed: 1 })],
    });
    expect(itemHasGap(withClaims)).toBe(false);
  });

  it("a skipped (not_needed) item is never a gap regardless of coverage", () => {
    const item = makeItem({
      quantity_needed: 4,
      status: "not_needed",
      claims: [makeClaim({ quantity_claimed: 1 })],
    });
    expect(itemHasGap(item)).toBe(false);
  });

  it("listStats doesn't count a packed-but-partial item as sorted — it would contradict its own gap count", () => {
    const item = makeItem({
      quantity_needed: 4,
      status: "packed",
      claims: [makeClaim({ quantity_claimed: 2 })],
    });
    const stats = listStats([item]);
    expect(stats.done).toBe(0);
    expect(stats.gaps).toBe(1);
    expect(stats.total).toBe(1);
  });

  it("listStats still counts a packed, fully-committed item as sorted", () => {
    const item = makeItem({
      quantity_needed: 4,
      status: "packed",
      claims: [makeClaim({ quantity_claimed: 4 })],
    });
    const stats = listStats([item]);
    expect(stats.done).toBe(1);
    expect(stats.gaps).toBe(0);
  });
});

describe("unsetQuantityTally — combined unit total (Picnic-blanket case)", () => {
  it("returns null with no commitments", () => {
    const item = makeItem({ quantity_needed: null, claims: [] });
    expect(unsetQuantityTally(item)).toBeNull();
  });

  it("returns null when the only claims are offers, never commitments", () => {
    const item = makeItem({
      quantity_needed: null,
      claims: [makeClaim({ kind: "offer", quantity_claimed: 2 })],
    });
    expect(unsetQuantityTally(item)).toBeNull();
  });

  it("units equal committer count when everyone brings one each", () => {
    const item = makeItem({
      quantity_needed: null,
      claims: [
        makeClaim({ trip_member_id: "sophie", quantity_claimed: 1 }),
        makeClaim({ trip_member_id: "callum", quantity_claimed: 1 }),
      ],
    });
    expect(unsetQuantityTally(item)).toEqual({ committerCount: 2, totalUnits: 2 });
  });

  it("units exceed committer count once one person brings more than one", () => {
    const item = makeItem({
      quantity_needed: null,
      claims: [makeClaim({ trip_member_id: "captain", quantity_claimed: 2 })],
    });
    expect(unsetQuantityTally(item)).toEqual({ committerCount: 1, totalUnits: 2 });
  });

  it("sums quantities across multiple committers, some bringing more than one", () => {
    const item = makeItem({
      quantity_needed: null,
      claims: [
        makeClaim({ trip_member_id: "captain", quantity_claimed: 2 }),
        makeClaim({ trip_member_id: "sophie", quantity_claimed: 1 }),
      ],
    });
    expect(unsetQuantityTally(item)).toEqual({ committerCount: 2, totalUnits: 3 });
  });
});

describe("groupItemsByPerson / groupItemsByCategory symmetry", () => {
  // Mirrors the regression from data/wpt-picnic-category-toggle/report.md
  // (firstmate repo): a list spanning multiple categories and claimants must
  // cluster correctly under both groupings, since SoleListSection renders
  // whichever one the toggle picks and the two must stay identical by
  // construction.
  const sophie = makeMember({ id: "sophie", display_name: "Sophie" });
  const callum = makeMember({ id: "callum", display_name: "Callum" });
  const memberById = new Map([
    [sophie.id, sophie],
    [callum.id, callum],
  ]);

  const coolBag = makeItem({
    name: "Cool bag",
    category: "Food",
    claims: [makeClaim({ trip_member_id: sophie.id })],
  });
  const sunCream = makeItem({
    name: "Sun cream",
    category: "Comfort",
    claims: [makeClaim({ trip_member_id: callum.id })],
  });
  const picnicBlanket = makeItem({
    name: "Picnic blanket",
    category: "Comfort",
    claims: [makeClaim({ trip_member_id: sophie.id })],
  });
  const iceStranded = makeItem({
    name: "Ice packs",
    category: "Food",
    quantity_needed: 1,
    claims: [],
  });
  const items = [coolBag, sunCream, picnicBlanket, iceStranded];

  it("clusters by category (multiple categories, first-seen order)", () => {
    const sections = groupItemsByCategory(items);
    expect(sections.map((s) => s.key)).toEqual(["Food", "Comfort"]);
    expect(sections[0].items).toEqual([coolBag, iceStranded]);
    expect(sections[1].items).toEqual([sunCream, picnicBlanket]);
  });

  it("clusters by person, with an uncommitted item in Needs someone", () => {
    const sections = groupItemsByPerson(items, memberById, null);
    const byLabel = new Map(sections.map((s) => [s.label, s.items]));
    expect(byLabel.get("Sophie")).toEqual([coolBag, picnicBlanket]);
    expect(byLabel.get("Callum")).toEqual([sunCream]);
    expect(byLabel.get("Needs someone")).toEqual([iceStranded]);
  });

  it("falls back to Other for uncategorised items", () => {
    const uncategorised = makeItem({ name: "Mystery item", category: null });
    const sections = groupItemsByCategory([uncategorised]);
    expect(sections).toEqual([
      { key: "Other", label: "Other", items: [uncategorised] },
    ]);
  });

  it("labels the viewer's own bucket 'You'", () => {
    const sections = groupItemsByPerson(items, memberById, sophie.id);
    const labels = sections.map((s) => s.label);
    expect(labels).toContain("You");
    expect(labels).not.toContain("Sophie");
  });

  it("keeps a split commitment in both people's sections", () => {
    const split = makeItem({
      name: "Firewood",
      quantity_needed: 4,
      claims: [
        makeClaim({ trip_member_id: sophie.id, quantity_claimed: 2 }),
        makeClaim({ trip_member_id: callum.id, quantity_claimed: 2 }),
      ],
    });
    const sections = groupItemsByPerson([split], memberById, null);
    const byLabel = new Map(sections.map((s) => [s.label, s.items]));
    expect(byLabel.get("Sophie")).toEqual([split]);
    expect(byLabel.get("Callum")).toEqual([split]);
  });

  it("never puts an offer-only item in Needs someone as covered", () => {
    // An offer never closes a gap, so an item with only an offer still
    // needs someone.
    const offerOnly = makeItem({
      quantity_needed: 1,
      claims: [makeClaim({ kind: "offer", trip_member_id: sophie.id })],
    });
    const sections = groupItemsByPerson([offerOnly], memberById, null);
    const byLabel = new Map(sections.map((s) => [s.label, s.items]));
    expect(byLabel.get("Needs someone")).toEqual([offerOnly]);
  });
});

describe("isNotableChangeAttribution", () => {
  it("is false when nothing has been changed since creation", () => {
    const item = makeItem({ last_changed_by: null, created_by: "nadia" });
    expect(isNotableChangeAttribution(item, [])).toBe(false);
  });

  it("is false when the editor is the item's own creator", () => {
    const item = makeItem({ last_changed_by: "nadia", created_by: "nadia" });
    expect(isNotableChangeAttribution(item, [])).toBe(false);
  });

  it("is false when the editor currently holds a claim on the item", () => {
    const item = makeItem({ last_changed_by: "sophie", created_by: "nadia" });
    const claims = [makeClaim({ trip_member_id: "sophie" })];
    expect(isNotableChangeAttribution(item, claims)).toBe(false);
  });

  it("is true when someone other than the creator or a current claimant edited it", () => {
    const item = makeItem({ last_changed_by: "callum", created_by: "nadia" });
    const claims = [makeClaim({ trip_member_id: "sophie" })];
    expect(isNotableChangeAttribution(item, claims)).toBe(true);
  });
});

describe("formatChangeAttribution", () => {
  it("describes a quantity change with the current value", () => {
    const item = makeItem({ last_changed_field: "quantity", quantity_needed: 3 });
    expect(formatChangeAttribution(item, "Nadia")).toBe(
      "Nadia changed the quantity to 3",
    );
  });

  it("describes an unset quantity as cleared", () => {
    const item = makeItem({ last_changed_field: "quantity", quantity_needed: null });
    expect(formatChangeAttribution(item, "Nadia")).toBe(
      "Nadia cleared the quantity",
    );
  });

  it("describes a category change with the current value", () => {
    const item = makeItem({ last_changed_field: "category", category: "Kitchen" });
    expect(formatChangeAttribution(item, "Sophie")).toBe(
      "Sophie changed the category to Kitchen",
    );
  });

  it("describes a cleared category", () => {
    const item = makeItem({ last_changed_field: "category", category: null });
    expect(formatChangeAttribution(item, "Sophie")).toBe(
      "Sophie cleared the category",
    );
  });

  it("describes a name change without restating the (already-visible) new name", () => {
    const item = makeItem({ last_changed_field: "name" });
    expect(formatChangeAttribution(item, "Callum")).toBe(
      "Callum renamed this item",
    );
  });

  it("describes a notes change", () => {
    const item = makeItem({ last_changed_field: "notes" });
    expect(formatChangeAttribution(item, "Callum")).toBe(
      "Callum updated the notes",
    );
  });

  it("returns null when there's nothing to report", () => {
    const item = makeItem({ last_changed_field: null });
    expect(formatChangeAttribution(item, "Callum")).toBeNull();
  });
});
