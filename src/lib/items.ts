import type { Item, ItemWithClaims, ListWithItems, TripMember } from "@/types/models";

/**
 * The closed set of item-level dietary attributes (0102) — a food ITEM
 * tagged with what it satisfies/avoids, not the same thing as the
 * person-level `dietary_tags` table (`add_dietary_tag`/`delete_dietary_tag`,
 * free text, a PERSON's own needs). Same "just a constant, edit it, commit"
 * pattern as `TARGETS` (src/lib/ops/targets.ts) and `EXCLUDED_TEST_EMAILS`
 * (src/lib/ops/test-accounts.ts) elsewhere in this codebase — extend it here,
 * and mirror the change in the database's own
 * `items_dietary_tags_closed_set` check constraint (migration 0102).
 */
export const DIETARY_TAGS = [
  "vegan",
  "vegetarian",
  "nut-free",
  "dairy-free",
  "gluten-free",
  "halal",
  "kosher",
] as const;

export type DietaryTag = (typeof DIETARY_TAGS)[number];

export const DIETARY_TAG_LABELS: Record<DietaryTag, string> = {
  vegan: "Vegan",
  vegetarian: "Vegetarian",
  "nut-free": "Nut-free",
  "dairy-free": "Dairy-free",
  "gluten-free": "Gluten-free",
  halal: "Halal",
  kosher: "Kosher",
};

/**
 * Five deep blue→rose hues, evenly spaced (205°–325°) — chosen so the icons
 * are tellable apart by colour, not just shape, once shrunk to badge size.
 * Deliberately outside the app's semantic palette (pine/ok = green,
 * amber = gold-brown, danger = red — see AGENTS.md Styling) so a dietary
 * badge is never mistaken for a status/coverage/warning signal. Each passes
 * WCAG AAA (7:1+) against both `--color-surface` and `--color-canvas`.
 */
export const DIETARY_TAG_COLORS: Record<DietaryTag, string> = {
  vegan: "#28587a",
  vegetarian: "#28287a",
  "nut-free": "#51287a",
  "dairy-free": "#7a287a",
  "gluten-free": "#7a2858",
  halal: "#1f5c4d",
  kosher: "#3d4f1f",
};

/**
 * Whether an item's free-text category should offer/show dietary tags.
 * Categories are free text with suggestions, not a fixed taxonomy (see
 * AGENTS.md), so there's no enum value to gate on — v1 is a
 * case-insensitive exact match against "food" (the category name this
 * project's own templates already seed). A category literally typed
 * "Foods" or "Snacks" won't trigger it; a known, accepted v1 limitation
 * rather than an attempt at fuzzy matching.
 */
export function isFoodCategory(category: string | null): boolean {
  return category !== null && category.trim().toLowerCase() === "food";
}

/**
 * Coverage math, defined once.
 *
 * Only commitments ("I'll bring it" / assigned) count toward coverage — an
 * offer ("I have a spare") is an open question to the group, not an answer,
 * so it must never close a gap. The two read differently on screen and they
 * count differently here, for the same reason.
 */
/**
 * Shortens a multi-word display name to "First L." for repeated, per-row
 * display (the same claimant's name next to many rows down a category-
 * grouped list). A single-word name (or an already privacy-masked token,
 * e.g. a dependent's "N.") passes through unchanged.
 */
export function shortDisplayName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return name;
  const first = words[0];
  const lastInitial = words[words.length - 1][0];
  return `${first} ${lastInitial}.`;
}

/**
 * Everyone (other than the viewer) with a claim — commitment or offer — on
 * an item, deduped by member. Backs the delete-confirm gate below: an item
 * only the actor themselves claimed (or nobody) still deletes in one click;
 * anyone else's claim needs a confirm step first (AGENTS.md).
 */
export function otherClaimants(
  item: ItemWithClaims,
  currentMemberId: string | null,
): { id: string; display_name: string }[] {
  const seen = new Map<string, string>();
  for (const c of item.claims) {
    if (c.trip_member_id === currentMemberId) continue;
    if (!seen.has(c.trip_member_id)) seen.set(c.trip_member_id, c.member.display_name);
  }
  return Array.from(seen, ([id, display_name]) => ({ id, display_name }));
}

/**
 * The delete-confirm dialog's title for an item someone else has claimed —
 * names them rather than a generic warning, matching the app's plain,
 * specific voice (AGENTS.md, `data/wpt-*-ux-audit` F-17/F-07).
 */
export function deleteClaimedItemPrompt(
  claimants: { display_name: string }[],
): string {
  const names = claimants.map((c) => shortDisplayName(c.display_name));
  if (names.length === 1) return `${names[0]}'s bringing this. Delete it anyway?`;
  if (names.length === 2) {
    return `${names[0]} and ${names[1]} are bringing this. Delete it anyway?`;
  }
  return `${names.length} people are bringing this. Delete it anyway?`;
}

/**
 * Whether the item's last edit (migration 0118, captain decision —
 * adversarial UX audit F-15) is a genuinely new fact worth surfacing, not
 * noise from the item's own creator or a current claimant editing their own
 * thing. Deliberately narrow: this is "who last touched name/category/
 * quantity/notes", not a history — the item itself only ever remembers one
 * such fact at a time.
 */
export function isNotableChangeAttribution(
  item: Pick<Item, "last_changed_by" | "created_by">,
  claims: Pick<ItemWithClaims["claims"][number], "trip_member_id">[],
): boolean {
  if (!item.last_changed_by) return false;
  if (item.last_changed_by === item.created_by) return false;
  if (claims.some((c) => c.trip_member_id === item.last_changed_by)) return false;
  return true;
}

/**
 * A quiet, factual one-liner — "Nadia changed the quantity to 3" — never a
 * change log or a count of edits (AGENTS.md, F-15: "not '3 changes by
 * Nadia'"). `changerName` is the caller's responsibility to resolve through
 * `trip_members_visible`-backed masking (same as every other member name in
 * this app, e.g. a dependent's anonymized name) — this function never reads
 * a raw name itself. Returns null when there's nothing to say, so callers
 * can render unconditionally.
 */
export function formatChangeAttribution(
  item: Pick<Item, "last_changed_field" | "category" | "quantity_needed">,
  changerName: string,
): string | null {
  switch (item.last_changed_field) {
    case "name":
      return `${changerName} renamed this item`;
    case "category":
      return item.category
        ? `${changerName} changed the category to ${item.category}`
        : `${changerName} cleared the category`;
    case "quantity":
      return item.quantity_needed === null
        ? `${changerName} cleared the quantity`
        : `${changerName} changed the quantity to ${item.quantity_needed}`;
    case "notes":
      return `${changerName} updated the notes`;
    default:
      return null;
  }
}

export function itemProgress(item: ItemWithClaims) {
  let committed = 0;
  let offered = 0;
  for (const c of item.claims) {
    if (c.kind === "offer") offered += c.quantity_claimed;
    // A provisional claim (clone_trip carrying last year's commitment
    // forward, migration 0114/0115) doesn't count toward coverage until
    // the claimant reconfirms it via confirm_provisional_claim — that's
    // the whole point of pencilling it in rather than restoring it outright.
    else if (!c.provisional) committed += c.quantity_claimed;
  }
  return { committed, offered, needed: item.quantity_needed };
}

/**
 * The add-item form's quantity field means one of two different things
 * depending on whether the item is assigned to someone at add time — a
 * stated group requirement ("we need 5 chairs") or a personal contribution
 * ("I'm bringing 2, others can also bring their own") — and the two must
 * never be conflated (captain decision 2026-08-01, migration 0103). This is
 * the one place that routing decision is made, so `addItemAction` and its
 * tests share it rather than re-deriving it.
 */
export function resolveAddItemQuantity(
  assigned: boolean,
  quantity: number,
): { quantityNeeded: number | null; claimQuantity: number | null } {
  return assigned
    ? { quantityNeeded: null, claimQuantity: quantity }
    : { quantityNeeded: quantity, claimQuantity: null };
}

/**
 * True once commitments already meet or exceed what's needed. Nothing
 * upstream checks this today — `claim_item` will happily add a third
 * commitment to a fully-covered item — so it exists to let the UI soften
 * "I'll bring it" once the group is already covered, not to block the claim
 * (two blankets is sometimes fine).
 *
 * `needed === null` is the "someone's bringing one, nobody's said how many"
 * state (Picnic-blanket case) — there's no target to reach, so one
 * commitment is already enough to soften the CTA the same way meeting a
 * numeric target does.
 */
export function isFullyCovered(item: ItemWithClaims): boolean {
  const { committed, needed } = itemProgress(item);
  if (needed === null) return committed >= 1;
  return needed > 0 && committed >= needed;
}

/**
 * An item the group still needs a human decision on. Skipped items are
 * settled by definition. Packed items are *usually* settled too, but not
 * always: a numeric-target item can be marked packed by its claimant while
 * only partially committed ("need 4, 2 covered, claimant packs their 2") —
 * packing your own share doesn't make the other 2 anybody's business, so the
 * remainder stays an open gap even though the item itself now reads "packed"
 * (captain decision 2026-08-02, adversarial UX audit F-12). A packed item
 * whose commitments already meet or exceed the target still closes as
 * before — this only reopens the *partial* case.
 *
 * `needed === null` (captain decision): a zero-commitment unset-quantity item
 * still counts as an open gap — same dashboard/digest/amber-dot treatment as
 * a numeric one — but the first commitment closes it, since there's no
 * target left to fall short of. Unaffected by the packed-partial carve-out
 * above: packing implies claiming, so a packed unset-quantity item always
 * has committed >= 1 and was never reachable here.
 */
export function itemHasGap(item: ItemWithClaims): boolean {
  if (item.status === "not_needed") return false;
  const { committed, needed } = itemProgress(item);
  if (needed === null) {
    return item.status === "packed" ? false : committed === 0;
  }
  return committed < needed;
}

/**
 * The unset-quantity tally shown on a list row (`ItemRow`, rendered as
 * "N total") and reused anywhere else that reads the same fact — the
 * combined unit total across every committer, not a plain headcount
 * (Picnic-blanket case, captain decision 2026-08-01: once one committer can
 * bring more than one, the group wants the total actually being brought).
 * `committerCount` still feeds the row's separate `AvatarCluster`. Returns
 * null when nobody's committed yet — callers gate rendering on that.
 */
export function unsetQuantityTally(
  item: ItemWithClaims,
): { committerCount: number; totalUnits: number } | null {
  const commitments = item.claims.filter((c) => c.kind === "assigned");
  if (commitments.length === 0) return null;
  const committerCount = new Set(commitments.map((c) => c.trip_member_id))
    .size;
  const totalUnits = commitments.reduce((sum, c) => sum + c.quantity_claimed, 0);
  return { committerCount, totalUnits };
}

export interface GapWithList {
  item: ItemWithClaims;
  list: Pick<ListWithItems, "id" | "name" | "subgroup_id" | "owner_member_id">;
}

/**
 * Every open gap across a trip's lists, with the list it lives on attached —
 * a gap needs its list's id for a deep link and name for a digest line, and
 * nothing upstream carries both together (every existing caller filters gaps
 * within one already-known list).
 */
export function gapsAcrossLists(lists: ListWithItems[]): GapWithList[] {
  return lists.flatMap((list) =>
    list.items.filter(itemHasGap).map((item) => ({ item, list })),
  );
}

/**
 * The subset of gaps that may leave the app. RLS already keeps other people's
 * personal lists out of `gaps` entirely, but it can't help with your *own* —
 * and the share digest is plain text pasted into a group chat, so "Medication"
 * would go with it. Anything outbound computes from the shared set only.
 */
export function shareableGaps(gaps: GapWithList[]): GapWithList[] {
  return gaps.filter((g) => !g.list.owner_member_id);
}

/**
 * Skipped items sink to the bottom of their own category/person section
 * rather than being pulled into one combined section — a stable sort so
 * relative order is otherwise untouched (Array.prototype.sort is stable).
 * Takes an optional status resolver so a client component can re-sort
 * against the trip store's live status (post-tick, pre-reload) instead of
 * the server-rendered snapshot baked into `item.status` — see
 * `GroupSections`' use of this for the "moves without a reload" behavior.
 */
export function sortSkippedLast(
  items: ItemWithClaims[],
  statusOf: (item: ItemWithClaims) => ItemWithClaims["status"] = (item) =>
    item.status,
): ItemWithClaims[] {
  return [...items].sort(
    (a, b) =>
      Number(statusOf(a) === "not_needed") -
      Number(statusOf(b) === "not_needed"),
  );
}

export interface PersonSection {
  key: string;
  label: string;
  items: ItemWithClaims[];
}

export interface CategorySection {
  key: string;
  label: string;
  items: ItemWithClaims[];
}

/**
 * "Group by category" — one bucket per `item.category` (falling back to
 * "Other"), in first-seen order. Shared between the full list page's own
 * Category/Person toggle and the trip page's inline sole-list view, same
 * reasoning as `groupItemsByPerson` below: the two stay identical by
 * construction rather than by convention. Whether a caller shows a header
 * per section (the full list page does, once there's more than one; the
 * inline sole-list view deliberately never does) is a render-time decision,
 * not part of this grouping.
 */
export function groupItemsByCategory(
  items: ItemWithClaims[],
): CategorySection[] {
  const byCategory = new Map<string, ItemWithClaims[]>();
  for (const item of items) {
    const key = item.category ?? "Other";
    byCategory.set(key, [...(byCategory.get(key) ?? []), item]);
  }
  return [...byCategory.entries()].map(([category, catItems]) => ({
    key: category,
    label: category,
    items: sortSkippedLast(catItems),
  }));
}

/**
 * "Group by person" (Option A, data/wpt-item-grouping-design/report.md
 * Part A.1/A.3) — one bucket per claimant with a section only if they
 * actually have ≥1 claim (commitment or offer) on the list; a split
 * commitment ("need 4, Sophie 2 + Callum 2") legitimately lands an item in
 * more than one person's bucket, which ItemRow already renders honestly —
 * each commitment chip carries its own claimant and quantity. Everything
 * with zero commitments (regardless of any offer) falls into its own
 * "Needs someone" bucket instead, reusing the same phrase as the per-item
 * gap chip and filter chip. Shared between the full list page's own
 * Category/Person toggle and the trip page's inline sole-list view so the
 * two stay identical by construction rather than by convention.
 *
 * `currentMemberId` labels the viewer's own bucket "You" rather than their
 * own name — the same "your own stuff is special" treatment the personal
 * tab already gets. Sorting happens on the real display name first, so
 * relabelling afterwards doesn't move the bucket out of alphabetical order.
 */
export function groupItemsByPerson(
  items: ItemWithClaims[],
  memberById: Map<string, Pick<TripMember, "display_name">>,
  currentMemberId?: string | null,
): PersonSection[] {
  const byPerson = new Map<string, ItemWithClaims[]>();
  for (const item of items) {
    const claimantIds = new Set(item.claims.map((c) => c.trip_member_id));
    for (const memberId of claimantIds) {
      byPerson.set(memberId, [...(byPerson.get(memberId) ?? []), item]);
    }
  }
  const needsSomeoneItems = items.filter(
    (i) => itemHasGap(i) && itemProgress(i).committed === 0,
  );
  const sections = [...byPerson.entries()]
    .sort((a, b) =>
      (memberById.get(a[0])?.display_name ?? "").localeCompare(
        memberById.get(b[0])?.display_name ?? "",
      ),
    )
    .map(([memberId, its]) => ({
      key: memberId,
      label:
        memberId === currentMemberId
          ? "You"
          : (memberById.get(memberId)?.display_name ?? "Someone"),
      items: sortSkippedLast(its),
    }));
  if (needsSomeoneItems.length > 0) {
    sections.push({
      key: "needs-someone",
      label: "Needs someone",
      items: needsSomeoneItems,
    });
  }
  return sections;
}

/** Roll-up for list cards and trip cards. */
export function listStats(items: ItemWithClaims[]) {
  const inPlay = items.filter((i) => i.status !== "not_needed");
  return {
    total: inPlay.length,
    // `done` remains the truthful solo/personal packing count. Group
    // headlines use `covered` below instead: another claimant's packed state
    // is deliberately masked, while shared coverage is visible to everyone.
    done: inPlay.filter((i) => i.status === "packed" && !itemHasGap(i)).length,
    covered: inPlay.filter((i) => !itemHasGap(i)).length,
    gaps: items.filter(itemHasGap).length,
    // `to_buy` is orthogonal to `status` (0098/D1) and never cleared on
    // pack — filtered here at read time, same pattern `residueStats.packLast`
    // already uses, so a stale flag left over after packing doesn't count.
    toBuy: inPlay.filter((i) => i.to_buy && i.status !== "packed").length,
  };
}

export interface ResidueStats {
  toBuy: number;
  needsCharge: number;
  packLast: number;
}

/**
 * Practical leftovers worth naming in the final stretch before departure —
 * not "how covered are we" (that's `listStats`' gaps) but "what's actually
 * still to do", for the dashboard's near-departure third row (F1/rec A).
 */
export function residueStats(items: ItemWithClaims[]): ResidueStats {
  const inPlay = items.filter((i) => i.status !== "not_needed");
  return {
    toBuy: inPlay.filter((i) => i.to_buy && i.status !== "packed").length,
    needsCharge: inPlay.filter((i) => i.charge_state === "needs_charge").length,
    packLast: inPlay.filter((i) => i.pack_last && i.status !== "packed").length,
  };
}

/**
 * How many items the viewer has personally committed to bring and hasn't
 * packed yet — the dashboard's first personal-obligation signal (F2/rec B).
 * Only commitments count, same rule as `itemProgress`: an offer is a
 * question, not an answer, so it never makes something "yours" to pack.
 */
export function yoursStillToPack(
  items: ItemWithClaims[],
  currentMemberId: string,
): number {
  return items.filter(
    (i) =>
      i.status !== "packed" &&
      i.status !== "not_needed" &&
      i.claims.some(
        (c) => c.kind === "assigned" && c.trip_member_id === currentMemberId,
      ),
  ).length;
}

/**
 * Gear still not confirmed back once a trip has ended: household crossings
 * (`item_claims.returned_at`) plus anything borrowed from outside the trip
 * entirely (`items.borrowed_returned_at`). Mirrors the trip page's own
 * wrap-up computation (`src/app/trips/[tripId]/(tabs)/page.tsx`), which
 * needs the full return-row shape for its checkboxes — this only needs a
 * count, for the dashboard's past-card third row (F1/rec A, replacing the
 * static "save as template" line, F4).
 */
export function unreturnedGearCount(
  lists: Pick<ListWithItems, "subgroup_id" | "owner_member_id" | "items">[],
  isGroupTrip: boolean,
): number {
  let count = 0;
  for (const list of lists) {
    // On a household's own list nothing crosses, and on a personal list
    // nothing left your own hands — only whole-trip lists send gear between
    // households, and only when there's more than one packer to cross with.
    const crossesHouseholds =
      isGroupTrip && list.subgroup_id === null && list.owner_member_id === null;
    for (const item of list.items) {
      if (item.status === "not_needed" || !item.is_gear) continue;
      if (item.borrowed_from !== null && item.borrowed_returned_at === null) {
        count++;
      }
      if (crossesHouseholds) {
        count += item.claims.filter((c) => c.returned_at === null).length;
      }
    }
  }
  return count;
}
