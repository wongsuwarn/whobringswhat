import type { SupabaseClient } from "@supabase/supabase-js";
import { joinTripViaCode, resolveInviteCode } from "@/lib/data/trips";
import type { TripMember } from "@/types/models";

/** join_trip_via_code's one refusal text, for a wrong code and (since 0127) for a missing or stale resolve alike. */
export const INVALID_INVITE_CODE = "invalid invite code";

export type JoinByCodeResult =
  | { status: "joined"; member: TripMember }
  | { status: "throttled" }
  | { status: "not_found" };

function isInvalidInviteCode(err: unknown): boolean {
  return (
    !!err &&
    typeof err === "object" &&
    "message" in err &&
    (err as { message: unknown }).message === INVALID_INVITE_CODE
  );
}

/**
 * Join by code, recovering once from a missing or stale resolve.
 *
 * Since 0127, join_trip_via_code only joins the trip this account most
 * recently resolved through the throttled resolve_invite_code, within 24
 * hours, with the same code. The join page resolves on render, so the normal
 * flow never notices. It does when the resolve the form was rendered after
 * no longer counts:
 *
 *   - the form was opened before 0127 was applied (no resolve stored);
 *   - two invites are open at once (the second page's resolve replaced the
 *     first's: one remembered trip per account);
 *   - the form sat open for more than 24 hours.
 *
 * In each case the code is still good, so this resolves it again, server
 * side and through the same throttle (a success costs nothing against the
 * failure budget), and retries the join exactly once. A code that has really
 * stopped working comes back as "not_found" or "throttled" from the resolve,
 * not as a join error. Anything else the join throws ("that name is already
 * taken", a network error, a refusal on the retry) is rethrown unchanged.
 *
 * Safe before 0127 too: there, the join searches by code itself, so it only
 * refuses a code that's really wrong, and the re-resolve then reports
 * not_found.
 */
export async function joinByCodeWithRecovery(
  supabase: SupabaseClient,
  code: string,
  input: { memberId?: string; displayName?: string },
): Promise<JoinByCodeResult> {
  try {
    const member = await joinTripViaCode(supabase, code, input);
    return { status: "joined", member };
  } catch (err) {
    if (!isInvalidInviteCode(err)) throw err;
  }

  const resolution = await resolveInviteCode(supabase, code);
  if (resolution.status !== "found") return { status: resolution.status };

  const member = await joinTripViaCode(supabase, code, input);
  return { status: "joined", member };
}
