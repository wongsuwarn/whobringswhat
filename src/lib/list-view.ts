import { groupItemsByCategory, groupItemsByPerson, itemHasGap } from "@/lib/items";
import { COURSE_LABELS, DINNER_COURSES, isDinnerCourse } from "@/lib/dinner";
import type { ItemWithClaims, TripMember } from "@/types/models";

export type ListViewFilter = "all" | "todo" | "gaps" | "charge" | "last";

/** Same name/notes/category substring match the server-side view uses for
 * `?q=` — shared so a client-side live filter (`GroupSections`) can match
 * identically rather than reimplementing the rule. */
export function itemMatchesQuery(i: ItemWithClaims, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  return (
    i.name.toLowerCase().includes(needle) ||
    (i.notes ?? "").toLowerCase().includes(needle) ||
    (i.category ?? "").toLowerCase().includes(needle)
  );
}

/**
 * Regroups already-computed category sections against each item's *live*
 * category (from the trip store), not the server-rendered snapshot they
 * were built from — the fix for `wpt-category-change-not-persisting`: a
 * category edit through the item sheet's chips writes correctly (the RPC
 * and the DB were never wrong), but `categorySections` is otherwise a
 * static server prop, so a row stayed listed under its *old* category's
 * heading until a real page reload recomputed it. Extracted as a pure
 * function (rather than living inline in `GroupSections.tsx`) so it's
 * unit-testable without React — `GroupSections` is the one caller.
 *
 * Mirrors `computeListViewState`'s own category grouping: regroup with
 * `groupItemsByCategory`, then drop the section label whenever there's
 * only one section left (a header over the only group is noise), and —
 * matching the active category chip filter's own behavior on a real
 * reload — drop an item whose live category no longer matches `activeCategory`
 * rather than leaving it stuck in a now-wrong filtered view.
 */
export function applyLiveCategories(
  sections: ListViewSection[],
  liveCategoryById: Map<string, string | null>,
  activeCategory: string | null,
): ListViewSection[] {
  const allItems = sections.flatMap((s) => s.items);
  let changed = false;
  const liveItems = allItems.map((item) => {
    const liveCategory = liveCategoryById.get(item.id);
    if (liveCategory === undefined || liveCategory === item.category) {
      return item;
    }
    changed = true;
    return { ...item, category: liveCategory };
  });
  if (!changed) return sections;
  const filtered = activeCategory
    ? liveItems.filter((item) => (item.category ?? "Other") === activeCategory)
    : liveItems;
  const grouped = groupItemsByCategory(filtered);
  const showHeaders = grouped.length > 1;
  return grouped.map((s) => ({
    key: s.key,
    label: showHeaders ? s.label : null,
    items: s.items,
  }));
}

export interface ListViewSection {
  key: string;
  label: string | null;
  items: ItemWithClaims[];
}

export function courseSectionLabel(item: Pick<ItemWithClaims, "course">): string {
  return isDinnerCourse(item.course) ? COURSE_LABELS[item.course] : COURSE_LABELS.other;
}

/** Courses are implicit: a section appears the moment something is on it. */
export function groupItemsByCourse(items: ItemWithClaims[]): ListViewSection[] {
  const buckets = new Map<string, ItemWithClaims[]>();
  for (const item of items) {
    const course = isDinnerCourse(item.course) ? item.course : "other";
    const list = buckets.get(course) ?? [];
    list.push(item);
    buckets.set(course, list);
  }
  return DINNER_COURSES.filter((course) => buckets.has(course)).map((course) => ({
    key: course,
    label: COURSE_LABELS[course],
    items: buckets.get(course) ?? [],
  }));
}

export function applyLiveCourses(
  sections: ListViewSection[],
  liveItems: ItemWithClaims[],
  activeCategory: string | null,
): ListViewSection[] {
  const known = new Set(sections.flatMap((section) => section.items.map((item) => item.id)));
  const byId = new Map(liveItems.map((item) => [item.id, item]));
  const merged = [
    ...sections.flatMap((section) => section.items).map((item) => byId.get(item.id) ?? item),
    ...liveItems.filter((item) => !known.has(item.id)),
  ];
  const filtered = activeCategory
    ? merged.filter((item) => courseSectionLabel(item) === activeCategory)
    : merged;
  return groupItemsByCourse(filtered);
}

/** The raw query params this view reads — same names on both the full list
 * page's URL and the trip page's. */
export interface ListViewSearchParams {
  filter?: string;
  category?: string;
  who?: string;
  q?: string;
  select?: string;
}

export interface ListViewState {
  filter: ListViewFilter;
  activeCategory: string | null;
  activeWho: string | null;
  query: string;
  selecting: boolean;
  showSearch: boolean;
  todoCount: number;
  gapCount: number;
  chargeCount: number;
  lastCount: number;
  categoryNames: string[];
  categoryCounts: Record<string, number>;
  whoEntries: { id: string; name: string; count: number }[];
  visibleItems: ItemWithClaims[];
  /** Both grouping shapes, always computed regardless of which is active —
   * a pure regrouping of items already loaded for this render — so the
   * client-side toggle (`GroupSections`) can switch between them instantly
   * instead of a server round trip. */
  categorySections: ListViewSection[];
  personSections: ListViewSection[];
}

const isTodo = (i: Pick<ItemWithClaims, "status">) =>
  i.status === "unclaimed" || i.status === "claimed";

export interface ListStatusCounts {
  itemsTotal: number;
  todoCount: number;
  gapCount: number;
  chargeCount: number;
  lastCount: number;
}

/**
 * The four status-derived badge counts (plus the plain item total), split
 * out of `computeListViewState` so a live client-side recompute (see
 * `GroupControls`) doesn't have to run the rest of that function's
 * category/person grouping just to refresh a filter chip's number. None of
 * these depend on the active filter/category/who/search — they're computed
 * over every item on the list, same as `computeListViewState` already did.
 */
export function computeStatusCounts(items: ItemWithClaims[]): ListStatusCounts {
  return {
    itemsTotal: items.length,
    todoCount: items.filter(isTodo).length,
    gapCount: items.filter(itemHasGap).length,
    chargeCount: items.filter(
      (i) => i.charge_state === "needs_charge" && i.status !== "not_needed",
    ).length,
    lastCount: items.filter(
      (i) => i.pack_last && i.status !== "not_needed" && i.status !== "packed",
    ).length,
  };
}

/**
 * Filter/search/category/person-grouping state for one list's items — the
 * single computation shared by the full list page
 * (`lists/[listId]/page.tsx`) and the trip page's inline sole-list
 * workspace (`SoleListSection`), so "categorize this item set" has exactly
 * one implementation rather than two that can drift. Status, category,
 * person and search are independent axes: every count and section here
 * respects the others (`inScope`) the same way the full list page's chip
 * links already did before this was extracted.
 */
export function computeListViewState(
  items: ItemWithClaims[],
  members: Pick<TripMember, "id" | "display_name">[],
  currentMemberId: string | null,
  searchParams: ListViewSearchParams,
  options?: { byCourse?: boolean },
): ListViewState {
  const filter: ListViewFilter =
    searchParams.filter === "gaps" ||
    searchParams.filter === "charge" ||
    searchParams.filter === "todo" ||
    searchParams.filter === "last"
      ? searchParams.filter
      : "all";
  const activeCategory = searchParams.category?.trim() || null;
  const activeWho = searchParams.who?.trim() || null;
  const query = searchParams.q?.trim() ?? "";
  const selecting = searchParams.select === "1";
  const showSearch = items.length > 12 || Boolean(query);

  const { todoCount, gapCount, chargeCount, lastCount } =
    computeStatusCounts(items);

  const matchesFilter = (i: ItemWithClaims) => {
    if (filter === "todo") return isTodo(i);
    if (filter === "gaps") return itemHasGap(i);
    if (filter === "charge")
      return i.charge_state === "needs_charge" && i.status !== "not_needed";
    if (filter === "last")
      return i.pack_last && i.status !== "not_needed" && i.status !== "packed";
    return true;
  };

  const matchesQuery = (i: ItemWithClaims) => itemMatchesQuery(i, query);

  // Category counts respect the status filter and search, so a chip never
  // promises rows that something else has already hidden.
  const inScope = items.filter((i) => matchesFilter(i) && matchesQuery(i));

  const byCourse = options?.byCourse === true;
  const categoryCounts = new Map<string, number>();
  for (const item of inScope) {
    const key = byCourse ? courseSectionLabel(item) : (item.category ?? "Other");
    categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1);
  }
  const categoryNames = byCourse
    ? DINNER_COURSES.map((course) => COURSE_LABELS[course]).filter((label) =>
        categoryCounts.has(label),
      )
    : [...categoryCounts.keys()].sort((a, b) => a.localeCompare(b));

  // Whose stuff it is — only worth offering once someone has actually said.
  const whoCounts = new Map<string, number>();
  for (const item of inScope) {
    if (item.for_member_id) {
      whoCounts.set(
        item.for_member_id,
        (whoCounts.get(item.for_member_id) ?? 0) + 1,
      );
    }
  }
  const memberById = new Map(members.map((m) => [m.id, m]));
  const whoEntries = [...whoCounts.entries()]
    .map(([id, count]) => ({
      id,
      name: memberById.get(id)?.display_name ?? "Someone",
      count,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const visibleItems = inScope.filter(
    (i) =>
      (!activeCategory ||
        (byCourse ? courseSectionLabel(i) : (i.category ?? "Other")) === activeCategory) &&
      (!activeWho || i.for_member_id === activeWho),
  );

  const categoryGroupSections = byCourse
    ? groupItemsByCourse(visibleItems)
    : groupItemsByCategory(visibleItems);
  // A header over the only group on the list is noise — grouping only
  // starts paying for itself once there are two groups to tell apart.
  // A dinner course is the organising fact, so its caption stays even alone.
  const showCategoryHeaders = byCourse || categoryGroupSections.length > 1;
  const categorySections: ListViewSection[] = categoryGroupSections.map(
    (s) => ({
      key: s.key,
      label: showCategoryHeaders ? s.label : null,
      items: s.items,
    }),
  );

  const personGroupSections = groupItemsByPerson(
    visibleItems,
    memberById,
    currentMemberId,
  );
  const personSections: ListViewSection[] = personGroupSections.map((s) => ({
    key: s.key,
    label: s.label,
    items: s.items,
  }));

  return {
    filter,
    activeCategory,
    activeWho,
    query,
    selecting,
    showSearch,
    todoCount,
    gapCount,
    chargeCount,
    lastCount,
    categoryNames,
    categoryCounts: Object.fromEntries(categoryCounts),
    whoEntries,
    visibleItems,
    categorySections,
    personSections,
  };
}
