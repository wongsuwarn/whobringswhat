"use client";

import Link from "next/link";
import { useSheet } from "@/components/SheetProvider";

/**
 * The row-as-link into an item's sidebar. Markup is unchanged from the
 * plain `<Link href={sheetHref} prefetch={false}>` this replaces — a
 * no-JS visitor, or one rendered outside a `SheetProvider` (the Lists tab's
 * wrap-up view, linking into a *different* list page), gets exactly that,
 * an ordinary navigable link. With JS on and inside a list page's
 * `SheetProvider`, the click is intercepted: `pushState` keeps the URL real
 * (refresh, share, and Back all still work) while the sheet opens from the
 * store with no server round trip.
 */
export function SheetLink({
  href,
  itemId,
  className,
  children,
}: {
  href: string;
  itemId: string;
  className?: string;
  children: React.ReactNode;
}) {
  const sheet = useSheet();
  return (
    <Link
      href={href}
      prefetch={false}
      className={className}
      onClick={(e) => {
        if (!sheet) return;
        e.preventDefault();
        sheet.openItem(itemId, href);
      }}
    >
      {children}
    </Link>
  );
}
