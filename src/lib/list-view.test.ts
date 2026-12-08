import { describe, expect, it } from "vitest";
import { applyLiveCategories, computeListViewState } from "@/lib/list-view";
import { makeClaim, makeItem, makeMember } from "@/lib/test-helpers";

describe("computeListViewState", () => {
  const sophie = makeMember({ id: "sophie", display_name: "Sophie" });
  const callum = makeMember({ id: "callum", display_name: "Callum" });
  const members = [sophie, callum];

  it("defaults to no filter, no category/who, and every item visible", () => {
    const tent = makeItem({ name: "Tent", category: "Shelter" });
    const state = computeListViewState(
      [tent],
      members,
      null,
      {},
    );
    expect(state.filter).toBe("all");
    expect(state.activeCategory).toBeNull();
    expect(state.activeWho).toBeNull();
    expect(state.query).toBe("");
    expect(state.selecting).toBe(false);
    expect(state.visibleItems).toEqual([tent]);
  });

  it("filters by status independently of category/who/search", () => {
    const packed = makeItem({
      name: "Stove",
      category: "Kitchen",
      status: "packed",
      claims: [makeClaim({ trip_member_id: sophie.id })],
    });
    const gap = makeItem({ name: "Lantern", category: "Kitchen" });
    const state = computeListViewState([packed, gap], members, null, {
      filter: "gaps",
    });
    expect(state.visibleItems).toEqual([gap]);
    // The category chip count still reflects the filtered scope, not the
    // unfiltered list — a chip must never promise a row the filter hid.
    expect(state.categoryCounts).toEqual({ Kitchen: 1 });
  });

  it("narrows visibleItems by category and who without disturbing counts of the other axis", () => {
    const tent = makeItem({
      name: "Tent",
      category: "Shelter",
      for_member_id: sophie.id,
    });
    const stove = makeItem({
      name: "Stove",
      category: "Kitchen",
      for_member_id: callum.id,
    });
    const state = computeListViewState([tent, stove], members, null, {
      category: "Shelter",
    });
    expect(state.visibleItems).toEqual([tent]);
    // Both categories still counted — the chip row itself offers "Kitchen"
    // as a switch, so it must not disappear once "Shelter" is active.
    expect(state.categoryCounts).toEqual({ Shelter: 1, Kitchen: 1 });
  });

  it("matches search against name, notes and category", () => {
    const match = makeItem({ name: "Head torch", category: "Lighting" });
    const noMatch = makeItem({ name: "Stove", category: "Kitchen" });
    const state = computeListViewState([match, noMatch], members, null, {
      q: "torch",
    });
    expect(state.visibleItems).toEqual([match]);
    expect(state.showSearch).toBe(true);
  });

  it("only headers category sections once there's more than one category", () => {
    const oneCategory = computeListViewState(
      [makeItem({ category: "Kitchen" }), makeItem({ category: "Kitchen" })],
      members,
      null,
      {},
    );
    expect(oneCategory.categorySections).toHaveLength(1);
    expect(oneCategory.categorySections[0].label).toBeNull();

    const twoCategories = computeListViewState(
      [makeItem({ category: "Kitchen" }), makeItem({ category: "Shelter" })],
      members,
      null,
      {},
    );
    expect(twoCategories.categorySections.map((s) => s.label)).toEqual([
      "Kitchen",
      "Shelter",
    ]);
  });

  it("labels the viewer's own person-section bucket 'You'", () => {
    const mine = makeItem({
      name: "Cool bag",
      claims: [makeClaim({ trip_member_id: sophie.id })],
    });
    const state = computeListViewState([mine], members, sophie.id, {});
    const labels = state.personSections.map((s) => s.label);
    expect(labels).toContain("You");
    expect(labels).not.toContain("Sophie");
  });
});

// Regression coverage for `wpt-category-change-not-persisting`: a category
// edit through the item sheet's chips writes correctly (the RPC and the
// DB were never wrong — confirmed live against the actual database), but
// `computeListViewState`'s `categorySections` is a server-rendered
// snapshot, computed once per render. `GroupSections.tsx` used to render
// that static snapshot directly, so an item kept showing under its *old*
// category's heading — with no error, and its chip visibly highlighting
// the new one — until a real page reload. `applyLiveCategories` is the
// fix: it regroups those same sections against each item's live category
// (read off the trip store), the same shape `GroupSections` already used
// for live status-based re-sorting.
describe("applyLiveCategories", () => {
  it("moves an item into its live category's section, dropping the header once only one section remains", () => {
    const knife = makeItem({ id: "knife", name: "Sharp knife", category: "Food" });
    const board = makeItem({ id: "board", name: "Chopping board", category: "Kitchen" });
    const sections = [
      { key: "Food", label: "Food", items: [knife] },
      { key: "Kitchen", label: "Kitchen", items: [board] },
    ];
    // The item sheet's category chip wrote "Kitchen" — reflected in the
    // trip store, not yet in `sections` (the stale snapshot above).
    const liveCategoryById = new Map([["knife", "Kitchen"]]);

    const regrouped = applyLiveCategories(sections, liveCategoryById, null);

    expect(regrouped).toHaveLength(1);
    expect(regrouped[0].items.map((i) => i.id)).toEqual(["knife", "board"]);
    // A header over the only group is noise — same rule
    // computeListViewState's own categorySections already applies.
    expect(regrouped[0].label).toBeNull();
  });

  it("returns the original sections unchanged when no live category diverges", () => {
    const knife = makeItem({ id: "knife", name: "Sharp knife", category: "Food" });
    const sections = [{ key: "Food", label: "Food", items: [knife] }];
    const liveCategoryById = new Map([["knife", "Food"]]);

    expect(applyLiveCategories(sections, liveCategoryById, null)).toBe(sections);
  });

  it("drops an item from an active category filter once its live category no longer matches", () => {
    const knife = makeItem({ id: "knife", name: "Sharp knife", category: "Food" });
    const apple = makeItem({ id: "apple", name: "Apple", category: "Food" });
    const sections = [{ key: "Food", label: null, items: [knife, apple] }];
    const liveCategoryById = new Map([["knife", "Kitchen"]]);

    // Viewing only the "Food" chip — mirrors computeListViewState's own
    // activeCategory filter, so a changed item drops out here too rather
    // than lingering in a filtered view it no longer belongs in.
    const regrouped = applyLiveCategories(sections, liveCategoryById, "Food");

    expect(regrouped).toHaveLength(1);
    expect(regrouped[0].items.map((i) => i.id)).toEqual(["apple"]);
  });
});
