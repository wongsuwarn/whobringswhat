"use client";

import Link from "next/link";
import { useLiveListStats } from "@/components/LiveListStats";
import { ProgressBar } from "@/components/ProgressBar";
import { EyeIcon, LockIcon } from "@/components/icons";
import { progressCount, progressLabel } from "@/lib/progress";
import type { TripPhase } from "@/lib/dates";
import type { ItemWithClaims } from "@/types/models";

/**
 * The full list page's subtitle line (solo checklist's date/pack-count
 * line, or the group scope-word/count line) plus the progress bar beneath
 * it — pulled into its own "use client" leaf so it can read the trip
 * store's live items via `useLiveListStats` (`LiveListStats.tsx`). A plain
 * Server Component can render a Client Component, but can't hand it a
 * function child, so this can't be a render-prop invoked inline from the
 * page — it has to be a leaf that takes plain data props, same reasoning
 * `MineRow` was pulled out of `mine/page.tsx` for.
 */
export function ListSubtitleLive({
  listId,
  serverItems,
  soloChecklist,
  soloSubline,
  soloProvisional,
  soloLeaveLabel,
  soloPhase,
  isShopping,
  packedAdj,
  directionsHref,
  scopeLabel,
  canWrite,
  isGroupTrip,
  scopeHref,
  isPersonal,
  desktopStatsRail = false,
}: {
  listId: string;
  serverItems: ItemWithClaims[];
  soloChecklist: boolean;
  soloSubline: string;
  soloProvisional: boolean;
  /** Already formatted by the caller — `soloLeave` when provisional, or
   * `"${startVerb} ${soloLeave}"` otherwise (this leaf doesn't have the
   * trip's vocab). Null when there's nothing to show. */
  soloLeaveLabel: string | null;
  soloPhase: TripPhase;
  isShopping: boolean;
  packedAdj: string;
  directionsHref: string | null;
  scopeLabel: string | null;
  canWrite: boolean;
  isGroupTrip: boolean;
  scopeHref: string;
  isPersonal: boolean;
  /** At `lg:` the full list page moves the live count and progress bar into
   * its utility rail; keep only the scope/date facts in the title block. */
  desktopStatsRail?: boolean;
}) {
  const stats = useLiveListStats(listId, serverItems);
  // A personal list is visible only to its owner and can keep a literal
  // packing count. Every shared group list uses observable coverage instead.
  const isGroupView = isGroupTrip && !isPersonal;
  const progress = progressCount(stats, isGroupView);
  const showSoloCompletion =
    !isGroupView && stats.total > 0 && progress === stats.total;
  const countLabel =
    stats.total > 0
      ? progressLabel(stats, {
          isGroupView,
          soloVerb: isShopping ? "bought" : packedAdj,
        })
      : null;

  return (
    <>
      {soloChecklist ? (
        <p className="mt-1 text-[13px] text-muted">
          {soloSubline || "No dates yet"}
          {soloProvisional && <span className="text-faint"> · dates TBC</span>}
          {soloLeaveLabel && soloPhase === "upcoming" && (
            <span className="font-medium text-amber-deep">
              {" "}
              · {soloLeaveLabel}
            </span>
          )}
          {soloPhase === "current" && (
            <span className="font-medium text-ok-deep"> · happening now</span>
          )}
          {soloPhase === "past" && <span className="text-faint"> · ended</span>}
          {countLabel && (
            <span className={desktopStatsRail ? "lg:hidden" : undefined}>
              {" · "}
              {countLabel}
            </span>
          )}
          {directionsHref && (
            <>
              {" · "}
              <a
                href={directionsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-pine underline-offset-2 hover:underline"
              >
                Directions
              </a>
            </>
          )}
        </p>
      ) : (
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
          {scopeLabel &&
            (canWrite && isGroupTrip ? (
              <Link
                href={scopeHref}
                title="Who can see it"
                className="inline-flex items-center gap-1 underline decoration-hairline-strong underline-offset-2 transition-colors hover:text-pine"
              >
                {isPersonal && <LockIcon className="h-3.5 w-3.5" />}
                {scopeLabel === "Everyone" && <EyeIcon className="h-3.5 w-3.5" />}
                {scopeLabel}
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1">
                {isPersonal && <LockIcon className="h-3.5 w-3.5" />}
                {scopeLabel === "Everyone" && <EyeIcon className="h-3.5 w-3.5" />}
                {scopeLabel}
              </span>
            ))}
          {scopeLabel && countLabel && (
            <span
              aria-hidden="true"
              className={`text-faint ${desktopStatsRail ? "lg:hidden" : ""}`}
            >
              ·
            </span>
          )}
          {countLabel && (
            <span className={desktopStatsRail ? "lg:hidden" : undefined}>
              {countLabel}
            </span>
          )}
          {!scopeLabel && !countLabel && "Empty so far"}
        </p>
      )}
      {!soloChecklist && stats.total > 0 && (
        <div
          className={`mt-1.5 max-w-56 ${desktopStatsRail ? "lg:hidden" : ""}`}
        >
          <ProgressBar done={progress} total={stats.total} />
        </div>
      )}
      {showSoloCompletion && (
        <p className="mt-2 text-[13px] text-ok-deep">
          All {isShopping ? "bought" : packedAdj}.
        </p>
      )}
    </>
  );
}
