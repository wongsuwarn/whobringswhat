"use client";

import { useMemo } from "react";
import { useTripStore } from "@/components/TripStoreProvider";
import type { ItemWithClaims } from "@/types/models";

/**
 * Resolves an item against the trip store's live copy, falling back to the
 * server-rendered prop when the store doesn't have it (not yet hydrated, or
 * genuinely not present). This is what makes a tick's optimistic paint show
 * up beyond the tick mark itself — the claim chip line 2 renders too, since
 * `ItemRow`/`MineRow` are plain functions with no data dependency of their
 * own (same trick as `ItemSheetSlot` → `ItemSheet`, report §3.2/§4):
 * calling them from inside this client component's render is enough to make
 * their whole output reactive, no changes to those files' own rendering
 * logic required.
 */
export function StoreItem({
  item,
  children,
}: {
  item: ItemWithClaims;
  children: (liveItem: ItemWithClaims) => React.ReactNode;
}) {
  const store = useTripStore();
  const live = useMemo(() => {
    for (const list of store.lists) {
      const found = list.items.find((it) => it.id === item.id);
      if (found) return found;
    }
    return item;
  }, [store.lists, item]);

  return <>{children(live)}</>;
}
