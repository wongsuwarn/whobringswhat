"use client";

import { useLiveMineSummary } from "@/components/MineSummaryLive";
import { BoltIcon } from "@/components/MineRow";
import { personalReadinessLabel } from "@/lib/progress";
import type { ListWithItems } from "@/types/models";

/**
 * The Mine tab's top summary line ("N of M still to pack across K lists") —
 * "use client" so it can read `useLiveMineSummary`'s trip-store-backed
 * counts; `MinePage` stays a Server Component, and a Server Component can
 * render a Client Component but can't hand it a function child, so this
 * can't be a render-prop invoked inline from the page.
 */
export function MinePlateSummary({
  viewingId,
  isGroupTrip,
  isSelf,
  viewingName,
  packVerb,
  packedAdj,
  serverLists,
  isDinner = false,
}: {
  viewingId: string;
  isGroupTrip: boolean;
  isSelf: boolean;
  viewingName: string;
  packVerb: string;
  packedAdj: string;
  serverLists: Pick<ListWithItems, "id" | "items">[];
  isDinner?: boolean;
}) {
  const summary = useLiveMineSummary(viewingId, isGroupTrip, serverLists);
  if (isDinner && summary.allMineCount > 0) {
    const n = summary.allMineCount;
    const things = `${n} thing${n === 1 ? "" : "s"}`;
    if (!isSelf) return <>{`${viewingName} is bringing ${things}.`}</>;
    return (
      <>
        {summary.outstanding === 0
          ? `You're bringing ${things}, all ready.`
          : `You're bringing ${things}. ${summary.outstanding} still to make, buy or pack.`}
      </>
    );
  }
  return (
    <>
      {personalReadinessLabel(summary, {
        isGroupTrip,
        isSelf,
        viewingName,
        packVerb,
        packedAdj,
      })}
    </>
  );
}

/**
 * The "Grab on the way out" banner heading, same live-recompute reasoning
 * as `MinePlateSummary` above.
 */
export function MineLastMinuteHeading({
  viewingId,
  isGroupTrip,
  isSelf,
  singleDay,
  serverLists,
}: {
  viewingId: string;
  isGroupTrip: boolean;
  isSelf: boolean;
  singleDay: boolean;
  serverLists: Pick<ListWithItems, "id" | "items">[];
}) {
  const summary = useLiveMineSummary(viewingId, isGroupTrip, serverLists);
  const grabHead = isSelf ? "Grab on the way out" : "Grabbing on the way out";
  const count = summary.lastMinuteCount;
  const grabTail = singleDay
    ? `${count} thing${count === 1 ? "" : "s"} to grab as you head out`
    : `${count} thing${count === 1 ? "" : "s"} that can't be packed early`;
  return <>{`${grabHead} — ${grabTail}`}</>;
}

/**
 * The "Plug in tonight" charge banner — same live-recompute reasoning as
 * `MinePlateSummary` above. Reads `flatCount` off the trip store rather
 * than the page's server-rendered `flat` array, so charging the one item
 * this banner is counting makes it update (and disappear once nothing's
 * left flat) in the same interaction instead of waiting for a reload.
 */
export function MineChargeBanner({
  viewingId,
  isGroupTrip,
  singleDay,
  showBanner,
  serverLists,
}: {
  viewingId: string;
  isGroupTrip: boolean;
  singleDay: boolean;
  showBanner: boolean;
  serverLists: Pick<ListWithItems, "id" | "items">[];
}) {
  const summary = useLiveMineSummary(viewingId, isGroupTrip, serverLists);
  const count = summary.flatCount;
  if (!showBanner || count === 0) return null;
  return (
    <p className="mb-2 flex items-center gap-2 bg-amber-soft px-3.5 py-2.5 text-[13.5px] font-semibold text-amber-deep">
      <BoltIcon className="h-4 w-4" />
      {singleDay ? "Plug in" : "Plug in tonight"} — {count} of yours still{" "}
      {count === 1 ? "needs" : "need"} charging
    </p>
  );
}
