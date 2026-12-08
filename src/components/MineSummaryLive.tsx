"use client";

import { useMemo } from "react";
import { useTripStore } from "@/components/TripStoreProvider";
import type { ItemWithClaims, ListWithItems } from "@/types/models";

export interface MineSummary {
  allMineCount: number;
  outstanding: number;
  flatCount: number;
  lastMinuteCount: number;
  listSpan: number;
}

/**
 * Recomputes the Mine tab's summary counts (outstanding, charge pile,
 * grab-last pile, list span) off the trip store's live lists rather than
 * the server-rendered snapshot — mirrors `MinePage`'s own `withMine`/
 * `outstanding`/`chargeables`/`lastMinute` derivation, so ticking an item
 * packed on this tab (or from the list detail page in another tab) updates
 * this summary in the same interaction instead of waiting for a reload.
 *
 * `serverLists` is this render's own server-fetched lists (`getTripBundle`'s
 * `lists`, unfiltered) — same fallback shape `useLiveListItems` gained for
 * the list page's own "N of M" counts (`wpt-packed-count-mismatch`): a list
 * the store doesn't have yet falls all the way back to the server copy, and
 * an item present in `serverLists` but missing from the store's copy of a
 * list it does have (the PR #153 race) is filled in from the server rather
 * than silently excluded from every roll-up here.
 */
export function useLiveMineSummary(
  viewingId: string,
  isGroupTrip: boolean,
  serverLists: Pick<ListWithItems, "id" | "items">[],
): MineSummary {
  const store = useTripStore();
  return useMemo(() => {
    const liveItemsByList = new Map(
      store.lists.map((list) => [
        list.id,
        new Map(list.items.map((item) => [item.id, item])),
      ]),
    );
    const withMine = serverLists
      .map((list) => {
        const live = liveItemsByList.get(list.id);
        const items = live
          ? list.items.map((server) => live.get(server.id) ?? server)
          : list.items;
        return items.filter(
          (i: ItemWithClaims) =>
            i.status !== "not_needed" &&
            (!isGroupTrip ||
              i.claims.some((c) => c.trip_member_id === viewingId)),
        );
      })
      .filter((items) => items.length > 0);

    const allMine = withMine.flat();
    const outstanding = allMine.filter((i) => i.status !== "packed").length;
    const flatCount = allMine.filter(
      (i) => i.charge_state === "needs_charge",
    ).length;
    const lastMinuteCount = allMine.filter(
      (i) => i.pack_last && i.status !== "packed",
    ).length;

    return {
      allMineCount: allMine.length,
      outstanding,
      flatCount,
      lastMinuteCount,
      listSpan: withMine.length,
    };
  }, [store.lists, viewingId, isGroupTrip, serverLists]);
}

