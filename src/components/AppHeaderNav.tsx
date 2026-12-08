"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HomeIcon } from "@/components/icons";
import { APP_HEADER_DESTINATIONS } from "@/lib/navigation";

/**
 * A second, explicit way home, sitting before the destinations at every
 * width — so the order reads the same on mobile, where "How it works" is
 * hidden, as on desktop.
 *
 * The mark has always linked home and still does. It is identity first and
 * navigation second, though, and a user looking for the way back reaches for
 * a home glyph rather than a logo; this is the affordance that admits it.
 *
 * Deliberately never takes an active/pine state the way the destinations do:
 * it is a way *back*, and going pine on `/` would announce "you are here" in
 * the one place nobody needs telling.
 *
 * The nudge is the alignment the captain asked for, and it is deliberately
 * *not* flush: centred in the row the icon hangs 3.75px below the stencil
 * text's ink bottom, and pulling it all the way up to level (the original
 * `-translate-y-[3.75px]`) read slightly too high. It now sits ~2px lower
 * than that text bottom, which is what looks balanced — so 1.75 = 3.75 − 2,
 * and every measured box below still applies, just offset by the 2px.
 *
 * The three boxes involved all disagree, which is why eyeballing it fails:
 *   - a nav link's own rect is its *line box*, bottom 27.25 — about 5px below
 *     where the text actually stops;
 *   - 11px uppercase mono has no descenders, so its ink bottom IS its
 *     baseline, ~21.8;
 *   - `HomeIcon`'s strokes stop at y=21 of a 24 viewBox, so a 16px render's
 *     ink bottom sits 14.67px down its own box, not 16.
 * Aligning to any other pair of those pushes the icon the wrong way — the
 * link's own line box in particular is ~5px too low, which is a much bigger
 * drop than the deliberate 2px here.
 *
 * The number is therefore font-metric dependent (it tracks the mono
 * baseline); re-measure it rather than reason about it if the stencil face or
 * its line-height changes, and keep the intended gap rather than the literal
 * value. A transform is out of flow, so it cannot push anything else in the
 * row around — the destinations' rects are unchanged to the hundredth of a
 * pixel, which is the evidence on both PRs that touched this.
 */
function HeaderHomeLink() {
  return (
    <Link
      href="/"
      aria-label="Home"
      className="-m-1.5 flex -translate-y-[1.75px] p-1.5 text-faint transition-colors hover:text-ink"
    >
      <HomeIcon className="h-4 w-4" title="Home" />
    </Link>
  );
}

/**
 * AppHeader's nav row, split out only so it can read the pathname client-side
 * for active-tab highlighting — same reasoning as TripNav. The links
 * themselves are plain `<Link>`s and work with JS off; only the active-state
 * visual depends on `usePathname()`. Mobile keeps Account as the single
 * global *destination* — How it works moves into that page's More section —
 * alongside the home link above, which is a way back rather than a
 * destination and so renders at every width. Account-owned destinations such
 * as My gear stay out of global chrome at every width.
 */
export function AppHeaderNav({ showOps }: { showOps: boolean }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Your account" className="flex items-center gap-4">
      {/* Founder-only, and dressed differently on purpose — the pine pill
          says "not part of the product" the way a plain stencil link
          can't. Everyone else simply never sees it. */}
      {showOps && (
        <Link
          href="/ops"
          aria-current={pathname.startsWith("/ops") ? "page" : undefined}
          className={`stencil rounded-full px-2 py-0.5 transition-colors ${
            pathname.startsWith("/ops")
              ? "bg-pine text-white"
              : "bg-pine-soft text-pine-deep hover:bg-pine hover:text-white"
          }`}
        >
          Ops
        </Link>
      )}
      <HeaderHomeLink />
      {APP_HEADER_DESTINATIONS.map((tab) => {
        const active = tab.activePrefixes.some((prefix) =>
          pathname.startsWith(prefix),
        );
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`stencil transition-colors ${
              tab.visibility === "desktop" ? "hidden sm:inline" : ""
            } ${active ? "text-pine" : "text-faint hover:text-ink"}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
