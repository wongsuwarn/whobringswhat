"use client";

import Link from "next/link";
import { useSheet } from "@/components/SheetProvider";

/**
 * The sheet's close affordances (backdrop, "Done"). Same trick as
 * `SheetLink` in reverse: a plain `<Link href={closeHref}>` navigates for a
 * no-JS visitor or one outside a `SheetProvider`, but that navigation only
 * moves the address bar via history.pushState under the hood — it never
 * fires `popstate`, so `SheetProvider`'s `openItemId` state (seeded once
 * from `initialOpenItemId` and otherwise only listening for `popstate`)
 * never learns the sheet should close, and it's stuck open. With JS on and
 * inside a `SheetProvider`, the click is intercepted to go through
 * `closeItem` instead, the same pushState-and-set-state path `openItem`
 * uses to open it.
 */
export function SheetCloseLink({
  href,
  className,
  children,
  ...rest
}: {
  href: string;
  className?: string;
  children?: React.ReactNode;
} & Omit<React.ComponentProps<typeof Link>, "href" | "className" | "children">) {
  const sheet = useSheet();
  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        if (!sheet) return;
        e.preventDefault();
        sheet.closeItem(href);
      }}
      {...rest}
    >
      {children}
    </Link>
  );
}
