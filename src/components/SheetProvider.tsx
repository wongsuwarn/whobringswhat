"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

interface SheetContextValue {
  openItemId: string | null;
  /** Pushes `href` (the same `?item=<id>` URL the plain `<Link>` would have
   * navigated to) without a Next navigation, and opens the sheet from the
   * store instead — the mechanism in the live-sync design report's §3.4. */
  openItem: (itemId: string, href: string) => void;
  /** Same trick in reverse, back to the list's own base URL. */
  closeItem: (href: string) => void;
  /** Which item's sheet has its name/notes editor open — `?edit_item=<id>`,
   * same URL-driven shape as `openItemId`/`?item=<id>`, so the item sheet's
   * rename form has a real no-JS/direct-load path (there's no longer a
   * standalone `/edit` page to fall back to). */
  editingItemId: string | null;
  openEdit: (itemId: string, href: string) => void;
  closeEdit: (href: string) => void;
}

const SheetContext = createContext<SheetContextValue | null>(null);

function itemIdFromSearch(search: string): string | null {
  return new URLSearchParams(search).get("item");
}

function editItemIdFromSearch(search: string): string | null {
  return new URLSearchParams(search).get("edit_item");
}

/**
 * Which item's sidebar is open is a fact about *this* list page's URL, not
 * trip-wide coordination state — so it's a separate, page-scoped context
 * from `TripStoreProvider`, mounted directly by `lists/[listId]/page.tsx`
 * (which has `searchParams`; a layout doesn't, so it couldn't seed
 * `initialOpenItemId` correctly even if this lived there instead).
 *
 * `?item=<id>` stays the real URL throughout: the server's own render used
 * `initialOpenItemId` to decide whether to show the sheet (unchanged, so a
 * direct load, a refresh, or JS-off still work exactly as before), and this
 * provider takes over from there via `pushState`/`popstate` so a hydrated
 * click never re-fetches the page.
 */
export function SheetProvider({
  initialOpenItemId,
  initialEditItemId = null,
  children,
}: {
  initialOpenItemId: string | null;
  /** Seeded from this page's own `?edit_item=` searchParam, same as
   * `initialOpenItemId` is from `?item=` — optional because most call
   * sites (confirm dialogs, anything outside a list page) never open the
   * item sheet's editor at all. */
  initialEditItemId?: string | null;
  children: React.ReactNode;
}) {
  const [openItemId, setOpenItemId] = useState(initialOpenItemId);
  const [editingItemId, setEditingItemId] = useState(initialEditItemId);

  // Pure client pushState/replaceState bypasses the Next router entirely,
  // so Back/Forward need their own handling here — otherwise the browser
  // moves the address bar and nothing on screen follows it.
  useEffect(() => {
    const onPopState = () => {
      setOpenItemId(itemIdFromSearch(window.location.search));
      setEditingItemId(editItemIdFromSearch(window.location.search));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const openItem = useCallback((itemId: string, href: string) => {
    window.history.pushState(null, "", href);
    setOpenItemId(itemId);
  }, []);

  const closeItem = useCallback((href: string) => {
    window.history.pushState(null, "", href);
    setOpenItemId(null);
  }, []);

  const openEdit = useCallback((itemId: string, href: string) => {
    window.history.pushState(null, "", href);
    setEditingItemId(itemId);
  }, []);

  const closeEdit = useCallback((href: string) => {
    window.history.pushState(null, "", href);
    setEditingItemId(null);
  }, []);

  return (
    <SheetContext.Provider
      value={{ openItemId, openItem, closeItem, editingItemId, openEdit, closeEdit }}
    >
      {children}
    </SheetContext.Provider>
  );
}

/**
 * Nullable on purpose: `ItemRow` also renders on the Lists tab's wrap-up
 * view, linking *into* the list page (`?item=` on a different URL) rather
 * than opening a sheet on the current page. That usage sits outside any
 * `SheetProvider`, so `SheetLink` falls back to an ordinary navigation
 * there — the correct behaviour, not a bug to work around.
 */
export function useSheet(): SheetContextValue | null {
  return useContext(SheetContext);
}
