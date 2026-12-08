import type { List, TripMember } from "@/types/models";

/** A list nobody but its owner can see — `owner_member_id` set. */
export function isPersonalList(list: Pick<List, "owner_member_id">): boolean {
  return list.owner_member_id !== null;
}

/**
 * Mirrors the can_write_list() guard in the database: a whole-group list is
 * writable by any member, a subgroup's list only by that subgroup, a personal
 * list only by its owner. The server is what actually enforces this — this is
 * here so the UI can hide controls that would fail rather than offering them.
 */
export function canWriteList(
  list: Pick<List, "subgroup_id" | "owner_member_id">,
  member: Pick<TripMember, "id" | "subgroup_id" | "role"> | null,
  /**
   * Everyone on the trip. Needed only for the organiser allowance below —
   * omit it and this falls back to the strict household rule, which is the
   * safe direction to be wrong in.
   */
  allMembers?: Pick<TripMember, "subgroup_id" | "user_id">[],
): boolean {
  if (!member) return false;

  // Personal: the owner, and nobody else — checked first so the organiser
  // allowance below can never reach a personal list. Mirrors 0070.
  if (list.owner_member_id) return list.owner_member_id === member.id;

  if (!list.subgroup_id) return true;
  if (list.subgroup_id === member.subgroup_id) return true;

  // The trip owner may set up a household's lists while nobody in it has
  // joined — mirrors can_write_list() in 0014. Self-revoking: the moment
  // someone in that household claims their name, this stops being true.
  if (member.role === "owner" && allMembers) {
    const householdHasJoined = allMembers.some(
      (m) => m.subgroup_id === list.subgroup_id && m.user_id !== null,
    );
    if (!householdHasJoined) return true;
  }

  return false;
}

/**
 * Whether anyone on the trip has been invited by name but hasn't linked an
 * account yet — i.e. whether there's still someone outside the app this
 * trip's coordination could usefully reach. `user_id` is null exactly for
 * that case (see migration 0001 and `subgroup_has_joined_member()` in 0014).
 */
export function hasUnjoinedMembers(
  members: Pick<TripMember, "user_id">[],
): boolean {
  return members.some((m) => m.user_id === null);
}

/**
 * Who an item on this list can be assigned to: a subgroup's own list only
 * assigns within that subgroup (there's no reason "Theo & Marcus" would appear
 * as an assignee on "Simon & Priya"'s private list); a whole-group list
 * can go to anyone; a personal list only ever goes to its owner, since nobody
 * else can see the item. A dependent (a small child, say) doesn't pack their
 * own bag, so they're never a valid "hand it to" — same reasoning as excluding
 * them from `isGroupTrip`.
 */
export function assignableMembersForList<
  M extends Pick<TripMember, "id" | "subgroup_id" | "is_dependent">,
>(list: Pick<List, "subgroup_id" | "owner_member_id">, members: M[]): M[] {
  const packers = members.filter((m) => !m.is_dependent);
  if (list.owner_member_id) {
    return packers.filter((m) => m.id === list.owner_member_id);
  }
  if (!list.subgroup_id) return packers;
  return packers.filter((m) => m.subgroup_id === list.subgroup_id);
}
