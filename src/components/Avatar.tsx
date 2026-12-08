"use client";

import { useRef } from "react";
import { initials, personColor } from "@/lib/avatar";
import { shortDisplayName } from "@/lib/items";

const SIZES = {
  sm: "h-5 w-5 text-[9px]",
  md: "h-[26px] w-[26px] text-[10.5px]",
  lg: "h-9 w-9 text-[13px]",
} as const;

export function Avatar({
  memberId,
  name,
  size = "md",
  ringed = false,
  color,
}: {
  memberId: string;
  name: string;
  size?: keyof typeof SIZES;
  ringed?: boolean;
  /** A chosen colour (trip_members.avatar_color); null/absent = the id hash. */
  color?: string | null;
}) {
  return (
    <span
      title={name}
      style={{ backgroundColor: color ?? personColor(memberId) }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${SIZES[size]} ${
        ringed ? "ring-2 ring-surface" : ""
      }`}
    >
      {initials(name)}
    </span>
  );
}

/**
 * Overlapping cluster, capped, with a +N overflow bead.
 *
 * Wrapped in `<details>`/`<summary>` so the full name list is reachable
 * with zero JS - a tap/click on the stack toggles it open, the same
 * disclosure idiom the item sheet's "Edit details" section already uses.
 * Hovering it on a pointer-capable device is a small client-side
 * enhancement on top (`mouseenter`/`mouseleave` flip the same native
 * `open` attribute); with JS off, only the click/tap path works, which is
 * the required baseline.
 *
 * Every call site here sits inside a `next/link` `<a>` (the dashboard's
 * trip card, the item row's `SheetLink`). Confirmed live
 * (`wpt-avatar-cluster-hover-names`) that a plain nested `<summary>` never
 * double-fires the browser's own navigation on its own (the native
 * default-action algorithm only activates the nearest interactive
 * ancestor of the actual click target) - but `next/link`'s `Link` still
 * needs its own guard: it attaches a React `onClick` that intercepts any
 * bubbled click inside the anchor to do its own client-side routing,
 * unlike the browser's native default action, it doesn't check whether an
 * inner element already consumed the click. `stopPropagation` on the
 * `<details>` click (not `preventDefault`, which would also cancel the
 * browser's own toggle) keeps that click from ever reaching `Link`.
 */
export function AvatarCluster({
  members,
  max = 5,
  size = "sm",
  align = "left",
}: {
  members: { id: string; display_name: string; avatar_color?: string | null }[];
  max?: number;
  size?: keyof typeof SIZES;
  /**
   * Which edge the name list opens from. The default hangs it off the
   * cluster's left edge, which is right wherever the cluster sits near the
   * start of its row. A `min-w-max` list has to open away from the nearest
   * viewport edge or it runs off the page: measured at 1024px on the Trips
   * & events people column, nine names overflowed the right edge by 16px
   * with `left`, and by 32px off the *left* edge with `right` once the same
   * cluster moved back to the start of the row below `lg`. `right-on-wide`
   * is that case — start-anchored while the row is stacked, end-anchored
   * once the row becomes columns.
   */
  align?: "left" | "right" | "right-on-wide";
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const shown = members.length > max ? members.slice(0, max - 1) : members;
  const extra = members.length - shown.length;

  const setOpenOnHover = (open: boolean) => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches
    ) {
      detailsRef.current?.toggleAttribute("open", open);
    }
  };

  return (
    <details
      ref={detailsRef}
      className="relative inline-block align-middle"
      onMouseEnter={() => setOpenOnHover(true)}
      onMouseLeave={() => setOpenOnHover(false)}
      onClick={(e) => e.stopPropagation()}
    >
      <summary
        className="flex cursor-pointer list-none items-center -space-x-1.5 [&::-webkit-details-marker]:hidden"
        aria-label={`Show names: ${members.map((m) => m.display_name).join(", ")}`}
      >
        {shown.map((m) => (
          <Avatar
            key={m.id}
            memberId={m.id}
            name={m.display_name}
            size={size}
            ringed
            color={m.avatar_color}
          />
        ))}
        {extra > 0 && (
          <span
            className={`inline-flex shrink-0 items-center justify-center rounded-full bg-faint font-semibold text-white ring-2 ring-surface ${SIZES[size]}`}
          >
            +{extra}
          </span>
        )}
      </summary>
      <ul
        className={`absolute top-full z-20 mt-1.5 min-w-max list-none rounded-lg border border-hairline-strong bg-surface p-1.5 shadow-[0_4px_16px_rgba(32,40,45,0.14)] ${
          align === "right"
            ? "right-0"
            : align === "right-on-wide"
              ? "left-0 lg:left-auto lg:right-0"
              : "left-0"
        }`}
      >
        {members.map((m) => (
          <li
            key={m.id}
            className="flex items-center gap-1.5 whitespace-nowrap px-1 py-1 text-[12px] font-medium text-ink"
          >
            <Avatar memberId={m.id} name={m.display_name} size="sm" color={m.avatar_color} />
            {shortDisplayName(m.display_name)}
          </li>
        ))}
      </ul>
    </details>
  );
}
