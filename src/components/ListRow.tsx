"use client";

import Link from "next/link";
import { useLiveListStats } from "@/components/LiveListStats";
import { progressCount, progressLabel } from "@/lib/progress";
import { TalkChip } from "@/components/MessageThread";
import type { Thread } from "@/lib/messages";
import type { ListWithItems } from "@/types/models";

/**
 * A list card on the trip page's index — "use client" (pulled out of
 * `(tabs)/page.tsx`, same reasoning `MineRow` was pulled out of
 * `mine/page.tsx`) so it can read the trip store's live items via
 * `useLiveListStats`, rather than the async Server Component page's static
 * snapshot. A Server Component can render a Client Component but can't hand
 * it a function child, so this can't stay a render-prop invoked inline from
 * the page.
 */
export function ListRow({
  list,
  tripId,
  showGaps,
  showGroupInfo,
  packedAdj,
  talk = null,
}: {
  list: ListWithItems;
  tripId: string;
  showGaps: boolean;
  /** Shared lists use coverage because another member's packed state is
   * masked. Personal/solo lists keep their literal packing count. */
  showGroupInfo: boolean;
  /** "packed" for both trip and event — see vocab. */
  packedAdj: string;
  /** Every conversation happening on this list's items, rolled into one. */
  talk?: Thread | null;
}) {
  const stats = useLiveListStats(list.id, list.items);
  const isShopping = list.kind === "shopping";
  const progress = progressCount(stats, showGroupInfo);
  const label = progressLabel(stats, {
    isGroupView: showGroupInfo,
    soloVerb: isShopping ? "bought" : packedAdj,
  });

  return (
    <Link
      href={`/trips/${tripId}/lists/${list.id}`}
      className="group flex items-center gap-4 border-b border-hairline px-3 py-3.5 transition-colors last:border-0 hover:bg-pine-soft/30"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-ink">{list.name}</p>
        {stats.total > 0 ? (
          <>
            <p className="mt-1.5 font-mono text-[11px] tabular-nums text-muted">
              {label}
            </p>
            {/* The track is `hairline-strong`, not `hairline`: since the
                Kit List composition pass this row sits directly on the
                paper rather than inside a white card, and the lighter rule
                colour all but disappeared against it (1.13:1). The meter's
                own fill, hue and geometry are untouched. */}
            <div className="mt-1.5 h-[5px] overflow-hidden rounded-full bg-hairline-strong">
              <div
                className="h-full rounded-full bg-ok"
                style={{
                  width: `${Math.round((progress / stats.total) * 100)}%`,
                }}
              />
            </div>
          </>
        ) : (
          <p className="mt-1 text-[12.5px] text-faint">Empty so far</p>
        )}
      </div>
      {showGaps && stats.gaps > 0 && (
        <span className="shrink-0 rounded-full bg-amber-soft px-2.5 py-1 text-[12px] font-semibold text-amber-deep">
          {stats.gaps} need{stats.gaps === 1 ? "s" : ""} someone
        </span>
      )}
      {talk && <TalkChip thread={talk} />}
      {/* The row lost its white card in the Kit List composition pass, and
          with it some of what said "this goes somewhere" — a documented
          failure mode on this exact screen (AGENTS.md: a first-time user
          read the old sole-list summary card as inert status). This is the
          codebase's own drill-in mark (`&rsaquo;` in faint, as on People's
          member rows and the join card), which carries that on paper for a
          fraction of the weight a card cost. */}
      <span
        aria-hidden="true"
        className="shrink-0 text-faint transition-colors group-hover:text-pine"
      >
        &rsaquo;
      </span>
    </Link>
  );
}
