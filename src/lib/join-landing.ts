import type { SupabaseClient } from "@supabase/supabase-js";
import { getTripLists, getTripSubgroups } from "@/lib/data/trips";
import {
  explicitJoinTargetLanding,
  firstContributionLanding,
} from "@/lib/activation";
import { type JoinTarget, targetTripPath } from "@/lib/join-target";
import type { TripMember } from "@/types/models";

/**
 * Where a fresh joiner lands, for every door.
 *
 * This lives here rather than beside one door's action because all three —
 * the share link, the per-member invite link and the short invite code — must
 * land in the same place. It used to sit inside `/join/[token]/actions.ts`,
 * so `joinTripByCodeAction` quietly redirected to the bare trip page instead:
 * a code-door joiner met a list *index* under a prompt reading "pick one
 * thing below and say you'll bring it", with nothing pickable below it. Same
 * rule AGENTS.md already states for the join RPCs — a change to how joining
 * works must not land in only one of the doors.
 */
export async function landingAfterJoin(
  supabase: SupabaseClient,
  member: TripMember,
  target: JoinTarget,
): Promise<string> {
  const explicitTarget = explicitJoinTargetLanding(member.trip_id, target);
  if (explicitTarget) return explicitTarget;

  // Joining has already succeeded, so a follow-up read failure must never
  // turn the successful join into a misleading error. The ordinary trip home
  // is the safe fallback; the activation route is only an enhancement.
  try {
    const [lists, subgroups] = await Promise.all([
      getTripLists(supabase, member.trip_id),
      getTripSubgroups(supabase, member.trip_id),
    ]);
    return firstContributionLanding({
      tripId: member.trip_id,
      lists,
      memberId: member.id,
      memberSubgroupId: member.subgroup_id,
      hasSubgroups: subgroups.length > 0,
    });
  } catch {
    return targetTripPath(member.trip_id, null);
  }
}
