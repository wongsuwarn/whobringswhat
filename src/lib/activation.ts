import { itemHasGap } from "@/lib/items";
import { targetTripPath, type JoinTarget } from "@/lib/join-target";
import type { ListWithItems } from "@/types/models";

export function memberHasCommitment(
  lists: Pick<ListWithItems, "items">[],
  memberId: string,
): boolean {
  return lists.some((list) =>
    list.items.some((item) =>
      item.claims.some(
        (claim) =>
          claim.trip_member_id === memberId &&
          claim.kind === "assigned" &&
          !claim.provisional,
      ),
    ),
  );
}

/** An explicit item/list/ask capability target always outranks onboarding. */
export function explicitJoinTargetLanding(
  tripId: string,
  target: JoinTarget,
): string | null {
  return target ? targetTripPath(tripId, target) : null;
}

export function shouldShowFirstContributionPrompt({
  isOwner,
  ended,
  hasCommitment,
  hasGapList,
}: {
  isOwner: boolean;
  ended: boolean;
  hasCommitment: boolean;
  hasGapList: boolean;
}): boolean {
  return !isOwner && !ended && !hasCommitment && hasGapList;
}

export function firstContributionHref({
  tripId,
  listId,
  inlineListId,
}: {
  tripId: string;
  listId: string;
  inlineListId: string | null;
}): string {
  return inlineListId === listId
    ? `/trips/${tripId}?filter=gaps`
    : `/trips/${tripId}/lists/${listId}?filter=gaps`;
}

/**
 * The default landing after a fresh join. Existing deep-link targets still
 * win in the server action; this only chooses a gap-first home when the new
 * member has no commitment waiting for them already.
 */
export function firstContributionLanding({
  tripId,
  lists,
  memberId,
  memberSubgroupId,
  hasSubgroups,
}: {
  tripId: string;
  lists: ListWithItems[];
  memberId: string;
  memberSubgroupId: string | null;
  hasSubgroups: boolean;
}): string {
  const tripHome = `/trips/${tripId}`;
  if (memberHasCommitment(lists, memberId)) return tripHome;

  const writableShared = lists.filter(
    (list) =>
      list.owner_member_id === null &&
      (list.subgroup_id === null || list.subgroup_id === memberSubgroupId),
  );
  const withGapCounts = writableShared.map((list) => ({
    list,
    gaps: list.items.filter(itemHasGap).length,
  }));
  const mostNeeded = withGapCounts.reduce<(typeof withGapCounts)[number] | null>(
    (best, candidate) =>
      candidate.gaps > 0 && (!best || candidate.gaps > best.gaps)
        ? candidate
        : best,
    null,
  );
  if (!mostNeeded) return tripHome;

  const wholeGroupLists = writableShared.filter(
    (list) => list.subgroup_id === null,
  );
  const inlineListId =
    !hasSubgroups &&
    wholeGroupLists.length === 1 &&
    mostNeeded.list.id === wholeGroupLists[0].id
      ? mostNeeded.list.id
      : null;

  return firstContributionHref({
    tripId,
    listId: mostNeeded.list.id,
    inlineListId,
  });
}
