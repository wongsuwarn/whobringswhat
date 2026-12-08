import type { ReactNode } from "react";

/**
 * Keeps a packing list as one linear column while moving its supporting
 * controls into a sticky utility rail at desktop widths. Below `lg` this is
 * still one vertical flow: tools, list, then add/import actions — the same
 * order the list pages use without the rail.
 *
 * The rail is one element rather than separately-sticky blocks, so coverage,
 * filters and capture controls scroll and stick as a single unit. The list
 * remains the first grid column; it is never split into cards or a second
 * item column.
 */
export function ListDesktopRailLayout({
  tools,
  children,
  actions,
  className,
}: {
  tools: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`contents lg:grid lg:grid-cols-[minmax(0,39rem)_minmax(0,1fr)] lg:items-start lg:gap-8 ${className ?? ""}`}
    >
      {/* Keep the narrow layout's DOM and visual order identical: tools,
          rows, actions. `display: contents` adds no spacing or wrapper box. */}
      <div className="contents lg:hidden">{tools}</div>
      <div className="contents lg:col-start-1 lg:row-start-1 lg:block lg:min-w-0">
        {children}
      </div>
      {actions && <div className="contents lg:hidden">{actions}</div>}

      {/* At desktop the same controls relocate as one sticky unit. The
          39rem list track is the current max-w-2xl container's 42rem minus
          its two 1.5rem gutters, so item rows keep their exact width. */}
      <aside
        aria-label="List tools"
        className="hidden lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:block lg:max-h-[calc(100vh-3rem)] lg:self-start lg:overflow-y-auto lg:border-l lg:border-hairline lg:pl-6"
      >
        {tools}
        {actions}
      </aside>
    </div>
  );
}
