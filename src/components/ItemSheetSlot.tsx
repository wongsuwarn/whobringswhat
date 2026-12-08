"use client";

import { useEffect, useRef } from "react";
import { ItemSheet } from "@/components/ItemSheet";
import { useSheet } from "@/components/SheetProvider";
import { useTripStore, type SelfMember } from "@/components/TripStoreProvider";
import { useGroupView } from "@/components/GroupViewProvider";
import { threadFor } from "@/lib/messages";
import { markThreadRead } from "@/lib/data/messages";
import { createClient } from "@/lib/supabase/client";
import type { ItemWithClaims, TripMember } from "@/types/models";
import type { Vocab } from "@/lib/vocab";

/**
 * Renders the item sidebar from the trip store instead of from a server
 * re-render — the read-only Phase 1 mechanism (live-sync design report
 * §3.4/§4): `ItemSheet` itself is a pure server component with no data
 * dependency of its own, so once `useTripStore()` holds `lists`, opening it
 * costs a `pushState` (see `SheetProvider`) and a client re-render, not a
 * fetch.
 *
 * Everything in `constants` is independent of *which* item is open — it's
 * computed once per page load by `lists/[listId]/page.tsx` from things the
 * store doesn't own (categories, gear identity, list scope, membership) —
 * so it's passed straight through rather than re-derived here. Re-deriving
 * it would mean a second mirror of rules like the category-casing ranking
 * in `getTripCategories` (which AGENTS.md says must track migration 0047),
 * which is a worse trade than passing eight extra props.
 */
export function ItemSheetSlot({
  suppressed,
  sheetBase,
  serverItems,
  constants,
}: {
  /** True while a delete/bulk-delete confirm dialog owns the screen. */
  suppressed: boolean;
  /** Current list URL with no `?item=`, `?group=` (and no other sheet-only
   * params) — the live `group` from `GroupViewProvider` is appended below,
   * so a client-side toggle to Person view is still reflected the moment
   * the sheet closes, rather than only after the next real navigation. */
  sheetBase: string;
  /** This render's server-fetched items for the one list this page can open
   * a sheet against (`list.items` on the full list page, `soleList.items`
   * on the trip page's inline view) — every item `SheetLink` can point at
   * here comes from this same set. Same fallback shape as `StoreItem`: the
   * store wins when it has the item, this covers the one render where it
   * doesn't yet. Closes a real bug (captain-reported, 2026-08-01): an item
   * added via the self-assign quick-add path (`addItemAction`'s second RPC
   * call, `claimItem`) landed on a redirect whose fresh data — confirmed
   * live, via a server-side log, to already include the item — didn't reach
   * this store on the very next render, so the sheet silently no-op'd
   * (`if (!item) return null`) despite the row itself, which reads through
   * `StoreItem`'s own fallback, rendering correctly. A plain add (no second
   * RPC) doesn't hit this. `router.refresh()` was tried first and reverted
   * — `OfflineProvider`'s own comment already rules it out here ("no longer
   * router.refresh()s, which would clobber not-yet-drained optimistic
   * state"); this fallback needs no round trip and can't race a dispatch. */
  serverItems: ItemWithClaims[];
  constants: {
    tripId: string;
    currentMemberId: string | null;
    /** This viewer's own trip-member identity — needed by `EnhancedForm` to
     * paint the optimistic "packing implies claiming" claim chip. Null on a
     * personal list belonging to nobody with an account, or when the
     * viewer isn't a member. */
    self: SelfMember | null;
    assignableMembers: Pick<TripMember, "id" | "display_name" | "avatar_color">[];
    allMembers: Pick<TripMember, "id" | "display_name">[];
    usedCategories: string[];
    showGroupInfo: boolean;
    /** See `ItemSheet`'s own doc — distinct from `showGroupInfo`, which is
     * also false on a personal list within a group trip. */
    isGroupTrip: boolean;
    listScopeLabel: string | null;
    vocab: Vocab;
    myPersonKey: string | null;
    canWrite: boolean;
    /** subgroup id -> household name, for the message byline. */
    subgroupNames: Record<string, string>;
    /** meal id -> meal name, for the "from {meal}" chip. */
    mealNames: Record<string, string>;
    isDinner?: boolean;
    actorIsHost?: boolean;
  };
}) {
  const sheet = useSheet();
  const store = useTripStore();
  const { group } = useGroupView();
  const openItemId = sheet?.openItemId ?? null;
  const sheetBaseWithGroup =
    group === "person"
      ? `${sheetBase}${sheetBase.includes("?") ? "&" : "?"}group=person`
      : sheetBase;

  const item = openItemId
    ? (store.lists.flatMap((l) => l.items).find((i) => i.id === openItemId) ??
      serverItems.find((i) => i.id === openItemId) ??
      null)
    : null;

  // Mirrors page.tsx's fire-and-forget mark-read (Phase 0): opening a
  // thread is what marks it read, and only on a group trip is there a
  // thread to mark. Without this, opening the sheet via pushState would
  // silently stop clearing the unread badge — the one write-shaped side
  // effect kept in an otherwise read-only phase, because "everything else
  // keeps working exactly as today" includes this.
  const lastMarked = useRef<string | null>(null);
  useEffect(() => {
    if (!openItemId || !constants.showGroupInfo) return;
    if (lastMarked.current === openItemId) return;
    lastMarked.current = openItemId;
    const supabase = createClient();
    markThreadRead(supabase, constants.tripId, openItemId).catch(() => {
      // A badge that stays lit is a much smaller problem than a thrown error.
    });
  }, [openItemId, constants.showGroupInfo, constants.tripId]);

  // Focus management for the JS-driven open/close (the no-JS/server-
  // rendered path has no JS to run this effect at all, so it degrades
  // correctly by construction — see AGENTS.md on ItemSheet's hookless
  // "renders fine from either side" property). On open: capture whatever
  // had focus (the row that triggered this), then move focus into the
  // sheet — its first focusable control if it has one, else the sheet's
  // own root (`tabIndex={-1}` in ItemSheet.tsx). While open: Tab/Shift+Tab
  // cycle within the sheet's own focusable elements, and Escape closes it
  // exactly as before — through `closeItem` (pushState + state), not a raw
  // history/back call, so it stays consistent with the backdrop/"Done"
  // affordances and with Back/Forward. On close (however it happens):
  // restore focus to the captured element, via the effect's own cleanup,
  // which React runs the moment `openItemId` changes away from this value.
  useEffect(() => {
    if (!openItemId || !sheet) return;

    const sheetEl = document.getElementById("item-sheet");
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Excludes `type="hidden"` inputs — every `EnhancedForm` on the sheet
    // carries several (item id, mutation id, etc.), and a hidden input
    // matches a plain `input:not([disabled])` selector even though the
    // browser refuses to actually focus it, which silently no-ops
    // `.focus()` when one happens to be first in DOM order. `offsetParent`
    // is the general "is this actually rendered" filter on top of that.
    const focusableSelector =
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const getFocusable = () =>
      sheetEl
        ? Array.from(sheetEl.querySelectorAll<HTMLElement>(focusableSelector)).filter(
            (el) => el.offsetParent !== null,
          )
        : [];

    if (sheetEl) {
      const first = getFocusable()[0];
      (first ?? sheetEl).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        sheet.closeItem(sheetBaseWithGroup);
        return;
      }
      if (e.key !== "Tab" || !sheetEl) return;
      const focusables = getFocusable();
      if (focusables.length === 0) {
        e.preventDefault();
        sheetEl.focus();
        return;
      }
      const firstEl = focusables[0];
      const lastEl = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === firstEl || !sheetEl.contains(document.activeElement)) {
          e.preventDefault();
          lastEl.focus();
        }
      } else if (
        document.activeElement === lastEl ||
        !sheetEl.contains(document.activeElement)
      ) {
        e.preventDefault();
        firstEl.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [openItemId, sheet, sheetBaseWithGroup]);

  if (!item || suppressed) return null;

  const returnTo = `${sheetBaseWithGroup}${sheetBaseWithGroup.includes("?") ? "&" : "?"}item=${item.id}`;
  const editingItemId = sheet?.editingItemId ?? null;

  return (
    <ItemSheet
      item={item}
      tripId={constants.tripId}
      listId={item.list_id}
      currentMemberId={constants.currentMemberId}
      self={constants.self}
      assignableMembers={constants.assignableMembers}
      allMembers={constants.allMembers}
      usedCategories={constants.usedCategories}
      showGroupInfo={constants.showGroupInfo}
      isGroupTrip={constants.isGroupTrip}
      closeHref={sheetBaseWithGroup}
      returnTo={returnTo}
      editingName={editingItemId === item.id}
      editItemHref={`${returnTo}&edit_item=${item.id}`}
      listScopeLabel={constants.listScopeLabel}
      vocab={constants.vocab}
      myPersonKey={constants.myPersonKey}
      canWrite={constants.canWrite}
      thread={
        constants.showGroupInfo ? threadFor(store.threads, item.id) : null
      }
      householdName={(subgroupId) =>
        subgroupId ? (constants.subgroupNames[subgroupId] ?? null) : null
      }
      mealName={item.meal_id ? (constants.mealNames[item.meal_id] ?? null) : null}
      isDinner={constants.isDinner === true}
      actorIsHost={constants.actorIsHost === true}
    />
  );
}
