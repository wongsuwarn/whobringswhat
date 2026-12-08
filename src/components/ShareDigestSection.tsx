"use client";

import { useLiveGapsAcrossLists } from "@/components/LiveListStats";
import { shareableGaps } from "@/lib/items";
import type { AskWithPeople, ListWithItems, TripMember } from "@/types/models";
import { buildShareDigest } from "@/lib/share-digest";
import { hasUnjoinedMembers } from "@/lib/lists";
import { ShareDigestButton } from "./ShareDigestButton";

/**
 * The quiet "share what's still needed" row, rendered identically from both
 * the Lists and Asks tabs so neither page duplicates the digest-building
 * logic or markup. Renders nothing when there's genuinely nothing to share,
 * or when everyone on the trip has already joined — every line it builds is
 * a deep link through the join flow, so it has no point once there's nobody
 * left outside the app for it to reach.
 *
 * "use client" so its gap count comes from the trip store's live items
 * (`useLiveGapsAcrossLists`) rather than a gap list computed once at
 * render time off `serverLists` — otherwise claiming the last spot on a
 * gap left this digest (and the exact text a group pastes into chat)
 * reporting something already covered until the next reload
 * (`wpt-live-aggregate-counts`, main-chain F-06 / returning-organizer
 * F-02). `shareableOnly` mirrors the caller's own prior choice of whether
 * to pre-filter with `shareableGaps` — the Lists tab needs it (a personal
 * list must never leave the app, even the owner's own), the Asks tab
 * never applied it and still doesn't here.
 */
export function ShareDigestSection({
  tripName,
  shareToken,
  serverLists,
  shareableOnly = false,
  openAsks,
  ended,
  members,
}: {
  tripName: string;
  shareToken: string;
  serverLists: Pick<
    ListWithItems,
    "id" | "name" | "subgroup_id" | "owner_member_id" | "items"
  >[];
  shareableOnly?: boolean;
  openAsks: AskWithPeople[];
  ended: boolean;
  members: Pick<TripMember, "user_id">[];
}) {
  const liveGaps = useLiveGapsAcrossLists(serverLists);
  const gaps = shareableOnly ? shareableGaps(liveGaps) : liveGaps;

  if (
    ended ||
    (gaps.length === 0 && openAsks.length === 0) ||
    !hasUnjoinedMembers(members)
  )
    return null;

  const siteOrigin = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const text = buildShareDigest({
    tripName,
    gaps,
    openAsks,
    siteOrigin,
    joinPath: `/join/${shareToken}`,
  });

  const parts = [
    gaps.length > 0 ? `${gaps.length} gap${gaps.length === 1 ? "" : "s"}` : null,
    openAsks.length > 0 ? `${openAsks.length} ask${openAsks.length === 1 ? "" : "s"}` : null,
  ].filter(Boolean);

  return (
    // One line and one button is not a panel: a hairline above it and the
    // paper underneath is the whole container it needs.
    <section className="flex flex-wrap items-center gap-2 border-t border-hairline pt-3">
      <span className="min-w-0 flex-1 text-[13px] text-muted">
        {parts.join(" and ")} still open
      </span>
      <ShareDigestButton text={text} shareTitle={tripName} />
    </section>
  );
}
