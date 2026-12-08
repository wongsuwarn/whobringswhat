"use client";

import { useLiveListStats } from "@/components/LiveListStats";
import { ProgressBar } from "@/components/ProgressBar";
import { progressCount, progressLabel } from "@/lib/progress";
import type { ItemWithClaims } from "@/types/models";

/** Live summary for the inline sole-list workspace. Shared lists headline
 * coverage; solo semantics remain a literal packed/bought count. */
export function SoleListStatsBlock({
  listId,
  serverItems,
  isGroupView,
  soloVerb,
}: {
  listId: string;
  serverItems: ItemWithClaims[];
  isGroupView: boolean;
  soloVerb: string;
}) {
  const stats = useLiveListStats(listId, serverItems);
  const progress = progressCount(stats, isGroupView);
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[15px] font-semibold text-ink">
          {stats.total > 0
            ? progressLabel(stats, {
                isGroupView,
                soloVerb,
                style: "of",
              })
            : "Empty so far"}
        </p>
        {isGroupView && stats.gaps > 0 && (
          <span className="shrink-0 rounded-full bg-amber-soft px-2.5 py-1 text-[12px] font-semibold text-amber-deep">
            {stats.gaps} need{stats.gaps === 1 ? "s" : ""} someone
          </span>
        )}
      </div>
      {stats.total > 0 && (
        <div className="mt-2">
          <ProgressBar done={progress} total={stats.total} />
        </div>
      )}
    </>
  );
}
