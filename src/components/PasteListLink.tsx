import Link from "next/link";

/** The promoted paste/import route shared by an empty list and the desktop
 * utility rail. Keeping this as one row prevents the rail from drifting back
 * to the old, easy-to-miss text link. */
export function PasteListLink({
  href,
  className = "mt-4",
}: {
  href: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={`${className} flex w-full items-center gap-3 rounded-xl border border-hairline bg-surface px-4 py-3 text-left transition-colors hover:bg-pine-soft/40`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold text-ink">
          Paste a list
        </span>
        <span className="block text-[12.5px] leading-snug text-muted">
          Copy from Notes or a spreadsheet — the columns can come too.
        </span>
      </span>
      <span className="stencil shrink-0 text-faint" aria-hidden="true">
        Paste
      </span>
    </Link>
  );
}
