"use client";

import { useMemo } from "react";
import { useTripStore } from "@/components/TripStoreProvider";
import { listStats, itemHasGap, type GapWithList } from "@/lib/items";
import { computeStatusCounts, type ListStatusCounts } from "@/lib/list-view";
import type { ItemWithClaims, ListWithItems } from "@/types/models";

/**
 * Resolves a list's live items from the trip store, falling back to this
 * render's own server-fetched items — same shape as `StoreItem`'s and
 * `ItemSheetSlot`'s per-item fallback (`serverItems`, PR #153), generalized
 * to a whole list: an item present in `serverItems` but missing from the
 * store's copy of this list (the exact PR #153 race — a redirect's fresh
 * data doesn't always reach the store on its very next render) is included
 * from `serverItems` rather than silently dropped from every "N of M"
 * roll-up. The store's own copy still wins per-item when it has one, so an
 * optimistic tick's live status/claims keep painting instantly. Confirmed
 * live (`wpt-packed-count-mismatch`) that without this, a self-assigned
 * quick-add's item is missing from every "N of M packed" count indefinitely
 * — not just for one render — since ordinary in-app tab navigation doesn't
 * remount `TripStoreProvider` (only a full page load does), and
 * `add_item_to_list` isn't one of the Tier-1 RPCs that broadcasts a
 * reconciling update either. */
export function useLiveListItems(
  listId: string,
  serverItems: ItemWithClaims[],
): ItemWithClaims[] {
  const store = useTripStore();
  return useMemo(() => {
    const list = store.lists.find((l) => l.id === listId);
    if (!list) return serverItems;
    const live = new Map(list.items.map((item) => [item.id, item]));
    const merged = serverItems.map((server) => live.get(server.id) ?? server);
    const known = new Set(serverItems.map((item) => item.id));
    const extras = list.items.filter((item) => !known.has(item.id));
    return extras.length === 0 ? merged : [...merged, ...extras];
  }, [store.lists, listId, serverItems]);
}

/**
 * A `listStats` roll-up (packed/total, gap count) off the trip store's live
 * items instead of the server-rendered snapshot, so ticking an item's status
 * updates every "N/M packed" summary on the same view in the same
 * interaction — no reload needed. `ItemRow`/`MineRow` already do this for a
 * single row via `StoreItem`; this is the same trick for the aggregate
 * counts derived across a whole list.
 *
 * A hook, not a render-prop component: this module must stay usable from
 * plain Server Components, which can render a Client Component but can't
 * pass it a function child (see `StoreItem`'s own note on this) — every
 * call site is itself a small "use client" leaf (`ListDoneTotal`,
 * `SoleListStatsBlock`, etc.), never invoked directly with JSX children
 * from server-rendered code.
 */
export function useLiveListStats(
  listId: string,
  serverItems: ItemWithClaims[],
): ReturnType<typeof listStats> {
  const items = useLiveListItems(listId, serverItems);
  return useMemo(() => listStats(items), [items]);
}

/** Same live-recompute trick, for the four status-derived filter-chip badges
 * (`GroupControls`). */
export function useLiveStatusCounts(
  listId: string,
  serverItems: ItemWithClaims[],
): ListStatusCounts {
  const items = useLiveListItems(listId, serverItems);
  return useMemo(() => computeStatusCounts(items), [items]);
}

/**
 * `gapsAcrossLists` off the trip store's live items rather than this
 * render's server-fetched `serverLists` snapshot — same per-list merge
 * `useLiveMineSummary` (`MineSummaryLive.tsx`) already does across a
 * whole trip, generalized so a caller can feed it whichever subset of
 * lists it cares about (the Lists tab's whole-trip gap digest, the Asks
 * tab's own). Without this, claiming the last spot on a gap leaves the
 * "N gaps still open" digest — and the text a group actually copies into
 * chat — reporting a gap that's already closed, since neither read
 * through the store before this hook existed (`wpt-live-aggregate-counts`).
 */
export function useLiveGapsAcrossLists(
  serverLists: Pick<
    ListWithItems,
    "id" | "name" | "subgroup_id" | "owner_member_id" | "items"
  >[],
): GapWithList[] {
  const store = useTripStore();
  return useMemo(() => {
    const liveItemsByList = new Map(
      store.lists.map((list) => [
        list.id,
        new Map(list.items.map((item) => [item.id, item])),
      ]),
    );
    return serverLists.flatMap((list) => {
      const live = liveItemsByList.get(list.id);
      const items = live
        ? list.items.map((server) => live.get(server.id) ?? server)
        : list.items;
      return items.filter(itemHasGap).map((item) => ({ item, list }));
    });
  }, [store.lists, serverLists]);
}
