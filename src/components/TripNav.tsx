"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { TRIP_THREAD_KEY, type ThreadTab, type UnreadThread } from "@/lib/messages";
import { tripNavMoreSections, tripNavPromotions } from "@/lib/navigation";
import { HomeIcon } from "@/components/icons";

/**
 * The trip nav: a thumb-reach bottom bar on phones, a quiet top tab row on
 * wider screens. Client-side only for pathname highlighting — the tabs
 * themselves are plain links to real routes, so everything stays linkable and
 * refresh-safe. Group list, My stuff and People are the stable primary
 * destinations. Food and Asks earn a primary slot once they have content or
 * an actionable/unread state; before then they remain one tap away in More.
 * Account-owned destinations never appear in this trip-scoped navigation.
 *
 * The bottom bar also carries a `sm:hidden` "Home" link back to the trips
 * list. It's additive rather than a peer tab: a filled pine circle and a
 * hairline divider mark it as leaving the trip, while More stays within the
 * trip's own navigation hierarchy. Desktop keeps the logo-only home path.
 */

function Icon({ d, filled = false }: { d: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

const ICONS = {
  lists: "M4.5 6.5h15M4.5 12h15M4.5 17.5h9",
  mine: "M12 11.6a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2zM4.8 20c.7-3.7 3.7-5.4 7.2-5.4s6.5 1.7 7.2 5.4",
  meals: "M5 13.5a7 7 0 0 0 14 0zM9.5 10.5V7.8M14.5 10.5V7.8M12 9.5V6",
  people:
    "M9 11.3a3.1 3.1 0 1 0 0-6.2 3.1 3.1 0 0 0 0 6.2zM3.5 19.5c.5-3 2.8-4.6 5.5-4.6s5 1.6 5.5 4.6M17 11.6a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8zM16 14.6c2.5.1 4.2 1.6 4.6 4.2",
  // Two arrows passing — the give-and-take of "anyone got…?" / "spare going".
  asks: "M4.5 8.5h13l-3.5-3.5M19.5 15.5h-13l3.5 3.5",
  more: "M5 12h.01M12 12h.01M19 12h.01",
} as const;

type TripNavItem = {
  href: string;
  label: string;
  icon: string;
  active: boolean;
  badge: number;
  badgeNoun: string;
};

export function TripNav({
  tripId,
  mineBadge,
  asksBadge,
  listsBadge = 0,
  mealsBadge = 0,
  unreadThreads = [],
  isGroupTrip,
  hasMeals,
  hasOpenAsks,
  mealsLabel = "Meals",
  listCount,
  hideMeals = false,
  isDinner = false,
}: {
  tripId: string;
  /** Count of the viewer's still-flat chargeables — the night-before nudge. */
  mineBadge: number;
  /** Open asks someone else posted, plus unread replies on them. Group-only. */
  asksBadge: number;
  /** Unread talk on items, plus talk about the trip itself. Group-only. */
  listsBadge?: number;
  /** Unread talk on meals. Group-only. */
  mealsBadge?: number;
  /**
   * Per-thread breakdown behind those two numbers, so the thread you're
   * looking at right now can be discounted. See the note in the trip layout:
   * the layout can't read the query string and the page marks a thread read
   * after the layout has already counted, so without this the badge doesn't
   * move until you navigate again.
   */
  unreadThreads?: UnreadThread[];
  /**
   * Solo trips still get the packing-up screen — pooling the charge pile and
   * the grab-on-the-way-out pile across lists is exactly as useful alone —
   * but "Mine" is the wrong word when there's no one else, and People has
   * nothing to say.
   */
  isGroupTrip: boolean;
  /**
   * Whether there's a food plan yet. Unlike every other tab, Meals used to
   * show unconditionally even on a brand-new trip with nothing on it — the
   * one un-gated tab. The route and its own empty state stay reachable
   * either way; this only hides the persistent nav slot until it earns one.
   */
  hasMeals: boolean;
  /** Any unresolved ask, including one posted by the viewer. */
  hasOpenAsks: boolean;
  /** "Food" for a single-day event's dish table, "Meals" otherwise. */
  mealsLabel?: string;
  /** How many lists the trip has — singularizes "Group lists" when there's just one. */
  listCount: number;
  hideMeals?: boolean;
  /** A dinner keeps the same three places under its own words. */
  isDinner?: boolean;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const base = `/trips/${tripId}`;

  // The thread the URL is showing has, by definition, just been read — the
  // page that rendered it wrote the last-seen mark on the way through.
  const openKey =
    params.get("item") ??
    params.get("ask") ??
    params.get("meal") ??
    (params.get("talk") === "1" ? TRIP_THREAD_KEY : null);
  const open = openKey
    ? unreadThreads.find((t) => t.key === openKey)
    : undefined;
  const discount = (tab: ThreadTab) =>
    open && open.tab === tab ? open.unread : 0;
  const promotionInput = {
    hasMeals,
    hasOpenAsks,
    asksBadge,
    isGroupTrip,
    hideMeals,
  };
  const promotions = tripNavPromotions(promotionInput);
  const moreSections = tripNavMoreSections(promotionInput);

  // Each tab's badge counts a different thing (unread talk, open asks, items
  // needing a charge) — the bare number in the pill doesn't say which, and
  // read alone by a screen reader ("3 Group lists") it sounds like a list
  // count. `badgeNoun` makes that explicit in the accessible name without
  // changing the terse visible pill.
  const listsTab: TripNavItem = {
    href: base,
    // "Lists" alone doesn't say *whose* — a first-time member on a group
    // trip needs to know this is the shared one, not a personal to-do.
    label: isDinner
      ? "The menu"
      : isGroupTrip
      ? listCount === 1
        ? "Group list"
        : "Group lists"
      : "Lists",
    icon: ICONS.lists,
    active: pathname === base || pathname.startsWith(`${base}/lists`),
    badge: Math.max(0, listsBadge - discount("lists")),
    badgeNoun: "unread",
  };
  const mineTab: TripNavItem = {
    href: `${base}/mine`,
    label: isDinner ? "My dishes" : isGroupTrip ? "My stuff" : "Packing up",
    icon: ICONS.mine,
    active: pathname.startsWith(`${base}/mine`),
    badge: mineBadge,
    badgeNoun: "to charge",
  };
  const peopleTab: TripNavItem = {
    // Present on multi-list solo trips too: it remains the route for turning
    // a solo plan into a shared one, without introducing a tab on the ordinary
    // one-list solo checklist.
    href: `${base}/people`,
    label: isDinner ? "Guests" : "People",
    icon: ICONS.people,
    active: pathname.startsWith(`${base}/people`),
    badge: 0,
    badgeNoun: "",
  };
  const mealsTab: TripNavItem = {
    href: `${base}/meals`,
    label: mealsLabel,
    icon: ICONS.meals,
    active: pathname.startsWith(`${base}/meals`),
    badge: Math.max(0, mealsBadge - discount("meals")),
    badgeNoun: "unread",
  };
  const asksTab: TripNavItem = {
    href: `${base}/asks`,
    label: "Asks",
    icon: ICONS.asks,
    active: pathname.startsWith(`${base}/asks`),
    badge: Math.max(0, asksBadge - discount("asks")),
    badgeNoun: "open",
  };

  // Keep the stable hierarchy first. Contextual destinations are promoted
  // after it, so a trip gaining its first meal or ask never moves the three
  // places people already know where to find.
  const tabs: TripNavItem[] = [
    listsTab,
    mineTab,
    peopleTab,
    ...(promotions.meals ? [mealsTab] : []),
    ...(promotions.asks ? [asksTab] : []),
  ];
  const moreItems: TripNavItem[] = [
    ...(moreSections.includes("meals") ? [mealsTab] : []),
    ...(moreSections.includes("asks") ? [asksTab] : []),
  ];
  const moreActive = moreItems.some((item) => item.active);
  const tabClass = (active: boolean) =>
    `relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-0.5 py-2 text-center text-[10.5px] font-medium transition-colors sm:-mb-px sm:flex-none sm:flex-row sm:gap-2 sm:border-b-2 sm:px-3 sm:py-2.5 sm:text-left sm:text-[13.5px] ${
      active
        ? "text-pine sm:border-pine"
        : "text-faint hover:text-muted sm:border-transparent sm:text-muted sm:hover:text-ink"
    }`;

  return (
    <nav
      aria-label="Trip sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:static sm:z-auto sm:mt-5 sm:border-t-0 sm:border-b sm:bg-transparent sm:pb-0 sm:backdrop-blur-none"
    >
      <div className="mx-auto flex w-full max-w-2xl items-stretch px-2 sm:justify-start sm:gap-2 sm:px-0">
        {/* Mobile-only "way back to your trips" — see the doc comment above.
            Hidden at sm: the header logo already covers desktop. */}
        <Link
          href="/"
          aria-label="Your trips and events"
          className="mr-0.5 flex flex-none flex-col items-center justify-center gap-0.5 border-r border-hairline pr-2 text-[10.5px] font-medium text-pine sm:hidden"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-pine text-white">
            <HomeIcon className="h-4 w-4" />
          </span>
          Home
        </Link>
        <div className="flex min-w-0 flex-1 justify-around sm:flex-none sm:justify-start sm:gap-2">
          {tabs.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={tab.active ? "page" : undefined}
              aria-label={
                tab.badge
                  ? `${tab.label}, ${tab.badge} ${tab.badgeNoun}`
                  : undefined
              }
              className={tabClass(tab.active)}
            >
              <span className="relative">
                <Icon d={tab.icon} />
                {tab.badge > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -right-2 -top-1 rounded-full bg-amber px-1 text-[9px] font-bold leading-[13px] text-white"
                  >
                    {tab.badge}
                  </span>
                ) : null}
              </span>
              {tab.label}
            </Link>
          ))}

          {/* A native disclosure keeps every secondary route available with
              JavaScript off. It opens upward above the fixed mobile bar and
              downward below the desktop tabs; the links themselves remain
              ordinary Next links and preserve direct/deep-link navigation. */}
          {moreItems.length > 0 && (
            <details className="group/more relative flex min-w-0 flex-1 justify-center sm:block sm:flex-none">
              <summary
                aria-current={moreActive ? "page" : undefined}
                aria-label="More trip sections"
                className={`${tabClass(moreActive)} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
              >
                <Icon d={ICONS.more} />
                More
              </summary>
              <ul className="absolute bottom-full right-0 z-40 mb-2 w-48 rounded-lg border border-hairline-strong bg-surface p-1.5 shadow-[0_4px_18px_rgba(32,40,45,0.16)] sm:bottom-auto sm:left-0 sm:right-auto sm:top-full sm:mb-0 sm:mt-2">
                {moreItems.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={item.active ? "page" : undefined}
                      aria-label={
                        item.badge
                          ? `${item.label}, ${item.badge} ${item.badgeNoun}`
                          : undefined
                      }
                      onClick={(event) =>
                        event.currentTarget
                          .closest("details")
                          ?.removeAttribute("open")
                      }
                      className={`flex items-center gap-2.5 px-3 py-2.5 text-[13.5px] font-medium transition-colors ${
                        item.active
                          ? "bg-pine-soft text-pine"
                          : "text-muted hover:bg-canvas hover:text-ink"
                      }`}
                    >
                      <span className="relative">
                        <Icon d={item.icon} />
                        {item.badge > 0 ? (
                          <span
                            aria-hidden="true"
                            className="absolute -right-2 -top-1 rounded-full bg-amber px-1 text-[9px] font-bold leading-[13px] text-white"
                          >
                            {item.badge}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex-1">{item.label}</span>
                      <span aria-hidden="true" className="text-faint">
                        &rsaquo;
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </nav>
  );
}
