"use client";

import { useEffect } from "react";
import Link from "next/link";
import { listUrl } from "@/lib/list-url";
import {
  categorySectionId,
  LONG_LIST_CATEGORY_THRESHOLD,
} from "@/lib/category-navigation";
import { useGroupView } from "@/components/GroupViewProvider";
import { FilterChip } from "@/components/FilterChip";
import { SearchIcon, XIcon } from "@/components/icons";
import { SubmitButton } from "@/components/SubmitButton";
import { useLiveStatusCounts } from "@/components/LiveListStats";
import type { ItemWithClaims } from "@/types/models";

/**
 * The status/category/person/search/select row beneath the grouping
 * toggle. Every link here preserves the other axes — including whichever
 * grouping is currently active — the same "independent axes" rule the
 * page already applied to filter/category/who/search. Living in the same
 * client component as the toggle (rather than staying server-rendered)
 * is what keeps these hrefs correct the instant someone flips the toggle:
 * a server-rendered link would still carry whatever grouping was active
 * at the last real page load.
 */
export function GroupControls({
  base,
  filter,
  activeCategory,
  activeWho,
  query,
  selecting,
  listId,
  serverItems,
  showGroupCoordination,
  stillToLabel,
  categoryNames,
  categoryCounts,
  whoEntries,
  showSearch,
  canToggleSelect,
}: {
  base: string;
  filter: "all" | "todo" | "gaps" | "charge" | "last";
  activeCategory: string | null;
  activeWho: string | null;
  query: string;
  selecting: boolean;
  /** The list these status counts belong to — read live off the trip
   * store (falling back to `serverItems`, the server-rendered snapshot)
   * so the four badges below refresh the instant a checkbox ticks,
   * without waiting for a reload. */
  listId: string;
  serverItems: ItemWithClaims[];
  showGroupCoordination: boolean;
  stillToLabel: string;
  categoryNames: string[];
  categoryCounts: Record<string, number>;
  whoEntries: { id: string; name: string; count: number }[];
  showSearch: boolean;
  canToggleSelect: boolean;
}) {
  const { group, liveQuery, setLiveQuery } = useGroupView();
  const { itemsTotal, todoCount, gapCount, chargeCount, lastCount } =
    useLiveStatusCounts(listId, serverItems);
  // A fresh `query` prop means a real navigation just landed (this page,
  // or the sole-list section on the trip page) — drop any in-flight live
  // typing so the input falls back to displaying the server's own value
  // rather than a stale keystroke from before the navigation.
  useEffect(() => {
    setLiveQuery(null);
  }, [query, setLiveQuery]);
  const displayedQuery = liveQuery ?? query;
  const showCategoryNavigation =
    group === "category" &&
    itemsTotal >= LONG_LIST_CATEGORY_THRESHOLD &&
    categoryNames.length > 1 &&
    activeCategory === null &&
    activeWho === null &&
    liveQuery === null;
  const urlFor = (
    over: {
      filter?: "all" | "todo" | "gaps" | "charge" | "last";
      category?: string | null;
      who?: string | null;
      select?: boolean;
    } = {},
  ) =>
    listUrl(base, {
      filter: over.filter ?? filter,
      category: over.category !== undefined ? over.category : activeCategory,
      who: over.who !== undefined ? over.who : activeWho,
      query,
      select: over.select ?? selecting,
      group,
    });

  return (
    <>
      {showCategoryNavigation && (
        <nav
          aria-label="Jump to category"
          className="mt-5 flex items-center gap-2"
        >
          <span className="stencil shrink-0 text-faint">Jump to</span>
          <div className="-my-1 flex min-w-0 gap-1.5 overflow-x-auto py-1">
            {categoryNames.map((name) => (
              <a
                key={name}
                href={`#${categorySectionId(name)}`}
                className="shrink-0 rounded-full border border-hairline px-2.5 py-1 text-[12.5px] text-muted transition-colors hover:border-pine hover:text-pine"
              >
                {name}
              </a>
            ))}
          </div>
        </nav>
      )}

      {itemsTotal > 0 && (todoCount > 0 || gapCount > 0 || chargeCount > 0 || lastCount > 0) && (
        <div className="mt-5 flex flex-wrap gap-2">
          <FilterChip href={urlFor({ filter: "all" })} active={filter === "all"}>
            All · {itemsTotal}
          </FilterChip>
          {todoCount > 0 && todoCount < itemsTotal && (
            <FilterChip
              href={urlFor({ filter: "todo" })}
              active={filter === "todo"}
            >
              {stillToLabel} · {todoCount}
            </FilterChip>
          )}
          {showGroupCoordination && gapCount > 0 && (
            <FilterChip
              href={urlFor({ filter: "gaps" })}
              active={filter === "gaps"}
              tone="amber"
            >
              Needs someone · {gapCount}
            </FilterChip>
          )}
          {chargeCount > 0 && (
            <FilterChip
              href={urlFor({ filter: "charge" })}
              active={filter === "charge"}
              tone="amber"
            >
              ⚡ Charge · {chargeCount}
            </FilterChip>
          )}
          {lastCount > 0 && (
            <FilterChip
              href={urlFor({ filter: "last" })}
              active={filter === "last"}
              tone="amber"
            >
              Grab on the way out · {lastCount}
            </FilterChip>
          )}
        </div>
      )}

      {categoryNames.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <FilterChip
            href={urlFor({ category: null })}
            active={activeCategory === null}
            tone="quiet"
          >
            Everything
          </FilterChip>
          {categoryNames.map((name) => (
            <FilterChip
              key={name}
              href={urlFor({ category: name })}
              active={activeCategory === name}
              tone="quiet"
            >
              {name} · {categoryCounts[name]}
            </FilterChip>
          ))}
        </div>
      )}

      {whoEntries.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="stencil text-faint">Belongs to</span>
          <FilterChip
            href={urlFor({ who: null })}
            active={activeWho === null}
            tone="quiet"
          >
            Anyone
          </FilterChip>
          {whoEntries.map(({ id, name, count }) => (
            <FilterChip
              key={id}
              href={urlFor({ who: id })}
              active={activeWho === id}
              tone="quiet"
            >
              {name} · {count}
            </FilterChip>
          ))}
        </div>
      )}

      {(showSearch || canToggleSelect) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {showSearch && (
            <form method="get" className="flex flex-1 items-center gap-2">
              {filter !== "all" && (
                <input type="hidden" name="filter" value={filter} />
              )}
              {activeCategory && (
                <input type="hidden" name="category" value={activeCategory} />
              )}
              {activeWho && <input type="hidden" name="who" value={activeWho} />}
              {selecting && <input type="hidden" name="select" value="1" />}
              <input
                name="q"
                value={displayedQuery}
                onChange={(e) => setLiveQuery(e.target.value)}
                placeholder="Search this list…"
                aria-label="Search this list"
                className="min-w-32 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-1.5 text-[13.5px] placeholder:text-faint focus:border-pine focus:outline-none"
              />
              <SubmitButton
                aria-label="Search"
                title="Search"
                className="shrink-0 rounded-lg border border-hairline-strong p-1.5 text-muted transition-colors hover:border-pine hover:text-pine"
              >
                <SearchIcon className="h-4 w-4" />
              </SubmitButton>
              {displayedQuery && (
                <Link
                  href={urlFor()
                    .replace(/([?&])q=[^&]*&?/, "$1")
                    .replace(/[?&]$/, "")}
                  onClick={() => setLiveQuery("")}
                  aria-label="Clear search"
                  title="Clear search"
                  className="-m-1 shrink-0 p-1 text-faint hover:text-ink"
                >
                  <XIcon className="h-4 w-4" />
                </Link>
              )}
            </form>
          )}
          {canToggleSelect && (
            <Link
              href={urlFor({ select: !selecting })}
              className={`stencil shrink-0 rounded-lg border px-3 py-1.5 transition-colors ${
                selecting
                  ? "border-pine bg-pine text-white"
                  : "border-hairline-strong text-muted hover:border-pine hover:text-pine"
              }`}
            >
              {selecting ? "Done selecting" : "Select"}
            </Link>
          )}
        </div>
      )}
    </>
  );
}
