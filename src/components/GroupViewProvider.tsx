"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Group } from "@/lib/list-url";

interface GroupViewContextValue {
  group: Group;
  /** Pushes `href` (the same URL a plain `<a>` would have navigated to)
   * without a Next navigation, and swaps the rendered grouping from data
   * already on the page instead of a server round trip. */
  setGroup: (group: Group, href: string) => void;
  /** Live, per-keystroke text typed into the search box — separate from
   * `query` (the last real `?q=` navigation) so `GroupSections` can filter
   * already-rendered rows client-side with no fetch/navigation. `null`
   * means "no live typing yet, fall back to the server-rendered `query`" —
   * distinct from `""`, which means the user has explicitly cleared the
   * box and every row should show. */
  liveQuery: string | null;
  setLiveQuery: (value: string | null) => void;
}

const GroupViewContext = createContext<GroupViewContextValue | null>(null);

function groupFromSearch(search: string): Group {
  return new URLSearchParams(search).get("group") === "person"
    ? "person"
    : "category";
}

/**
 * Category/person grouping is a fact about *this* list's URL, the same
 * shape as `SheetProvider`'s `?item=` handling: `pushState` keeps the URL
 * real (refresh, share, and Back all still work) while the toggle switches
 * views from data already on the page, not a fetch. Also mirrors
 * `SheetProvider`'s reasoning for needing its own `popstate` listener —
 * `pushState` moves the address bar without involving the Next router, so
 * Back/Forward need to be handled here explicitly or the URL and the
 * rendered view drift apart.
 */
export function GroupViewProvider({
  initialGroup,
  children,
}: {
  initialGroup: Group;
  children: React.ReactNode;
}) {
  const [group, setGroupState] = useState<Group>(initialGroup);
  const [liveQuery, setLiveQuery] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setGroupState(groupFromSearch(window.location.search));
      // A real navigation (Back/Forward) re-renders with a fresh server
      // `query` prop, so drop any in-flight live typing rather than let it
      // keep masking rows against a search term that's no longer current.
      setLiveQuery(null);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const setGroup = useCallback((next: Group, href: string) => {
    window.history.pushState(null, "", href);
    setGroupState(next);
  }, []);

  return (
    <GroupViewContext.Provider
      value={{ group, setGroup, liveQuery, setLiveQuery }}
    >
      {children}
    </GroupViewContext.Provider>
  );
}

export function useGroupView(): GroupViewContextValue {
  const ctx = useContext(GroupViewContext);
  if (!ctx) {
    throw new Error("useGroupView must be used within a GroupViewProvider");
  }
  return ctx;
}
