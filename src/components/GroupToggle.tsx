"use client";

import { listUrl } from "@/lib/list-url";
import { useGroupView } from "@/components/GroupViewProvider";

/**
 * The Category/Person segmented control. Markup and hrefs are unchanged
 * from the plain `<a href>` pair this replaces — a no-JS visitor gets an
 * ordinary navigation. With JS on, the click is intercepted: the view
 * swaps instantly from grouping data already on the page (both `category`
 * and `person` sections are computed on every render regardless of which
 * is showing — see `GroupSections`), with no server round trip.
 */
export function GroupToggle({
  base,
  filter,
  activeCategory,
  activeWho,
  query,
  selecting,
  categoryLabel = "Category",
}: {
  base: string;
  filter: string;
  activeCategory: string | null;
  activeWho: string | null;
  query: string;
  selecting: boolean;
  categoryLabel?: string;
}) {
  const { group, setGroup } = useGroupView();
  const hrefFor = (g: "category" | "person") =>
    listUrl(base, {
      filter,
      category: activeCategory,
      who: activeWho,
      query,
      select: selecting,
      group: g,
    });
  const categoryHref = hrefFor("category");
  const personHref = hrefFor("person");

  return (
    <div className="mt-5 flex items-center gap-2">
      <span className="stencil text-faint">View</span>
      <div className="inline-flex overflow-hidden rounded-full border border-hairline-strong">
        <a
          href={categoryHref}
          onClick={(e) => {
            e.preventDefault();
            setGroup("category", categoryHref);
          }}
          className={`px-3 py-1 text-[12.5px] transition-colors ${
            group === "category"
              ? "bg-pine text-white"
              : "text-muted hover:text-pine"
          }`}
        >
          {categoryLabel}
        </a>
        <a
          href={personHref}
          onClick={(e) => {
            e.preventDefault();
            setGroup("person", personHref);
          }}
          className={`px-3 py-1 text-[12.5px] transition-colors ${
            group === "person"
              ? "bg-pine text-white"
              : "text-muted hover:text-pine"
          }`}
        >
          Person
        </a>
      </div>
    </div>
  );
}
