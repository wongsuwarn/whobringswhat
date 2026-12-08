import Link from "next/link";
import type { TripPreview, TripPreviewItem } from "@/lib/data/trips";
import {
  previewItemCount,
  representativePreviewItems,
} from "@/lib/join-preview";
import { vocab } from "@/lib/vocab";

/**
 * Real, already-masked list content behind an invite. Three representative
 * gaps provide proof without putting a long inventory between an invitee and
 * joining; the complete safe preview remains available through a native,
 * closed-by-default disclosure. Personal lists and private packed state have
 * already been removed/masked by the preview RPC (migration 0113).
 */
export function JoinListPreview({
  preview,
  signInHref,
}: {
  preview: TripPreview;
  signInHref?: string;
}) {
  const listsWithItems = preview.lists.filter((list) => list.items.length > 0);
  if (listsWithItems.length === 0) return null;

  const v = vocab(preview.kind);
  const representatives = representativePreviewItems(preview);
  const totalItems = previewItemCount(preview);
  const totalGaps = preview.lists.reduce((sum, list) => sum + list.gap_count, 0);
  const multipleLists = listsWithItems.length > 1;

  return (
    <section className="mt-6 border-t border-hairline-strong pt-5">
      <div className="flex items-baseline gap-3">
        <p className="stencil text-faint">
          {totalGaps > 0 ? "What's still needed" : "What's on the list"}
        </p>
        <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
        {totalGaps > 0 && (
          <span className="shrink-0 text-aside text-amber-deep">
            {totalGaps} still need{totalGaps === 1 ? "s" : ""} someone
          </span>
        )}
      </div>

      <ul className="mt-2 divide-y divide-hairline">
        {representatives.map(({ item, listName }) => (
          <PreviewItemRow
            key={item.id}
            item={item}
            packedAdj={v.packedAdj}
            context={multipleLists ? listName : null}
            signInHref={signInHref}
          />
        ))}
      </ul>

      {totalItems > representatives.length && (
        <details className="group mt-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-[13px] font-medium text-pine transition-colors hover:text-pine-deep [&::-webkit-details-marker]:hidden">
            <span
              aria-hidden="true"
              className="text-faint transition-transform group-open:rotate-90"
            >
              &rsaquo;
            </span>
            Show all {totalItems}
          </summary>
          <div className="mt-3 space-y-5 border-t border-hairline pt-3">
            {listsWithItems.map((list) => (
              <section key={list.id}>
                <div className="flex items-baseline gap-2">
                  <h2 className="text-read font-semibold text-ink">{list.name}</h2>
                  <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
                  {list.gap_count > 0 && (
                    <span className="shrink-0 text-aside text-amber-deep">
                      {list.gap_count} open
                    </span>
                  )}
                </div>
                <div className="mt-2 pl-1">
                  {groupByCategory(list.items).map((group) => (
                    <div
                      key={group.category ?? "__uncategorised__"}
                      className="mt-3 first:mt-0"
                    >
                      {group.category && (
                        <p className="stencil text-aside text-faint">
                          {group.category}
                        </p>
                      )}
                      <ul className="divide-y divide-hairline">
                        {group.items.map((item) => (
                          <PreviewItemRow
                            key={item.id}
                            item={item}
                            packedAdj={v.packedAdj}
                            signInHref={signInHref}
                          />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

/** Items already arrive sorted by category (nulls last), then name. */
function groupByCategory(
  items: TripPreviewItem[],
): { category: string | null; items: TripPreviewItem[] }[] {
  const groups: { category: string | null; items: TripPreviewItem[] }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && last.category === item.category) {
      last.items.push(item);
    } else {
      groups.push({ category: item.category, items: [item] });
    }
  }
  return groups;
}

function coverageLabel(item: TripPreviewItem): string {
  if (item.status === "not_needed") return "Not needed";
  if (item.needed === null) {
    return item.committed === 0
      ? "Nobody's said yet"
      : `${item.committed} bringing it`;
  }
  if (item.committed === 0) return `Need ${item.needed}`;
  if (item.committed >= item.needed) {
    return `Covered — ${item.committed} of ${item.needed}`;
  }
  return `${item.committed} of ${item.needed} covered`;
}

function PreviewItemRow({
  item,
  packedAdj,
  context,
  signInHref,
}: {
  item: TripPreviewItem;
  packedAdj: string;
  context?: string | null;
  signInHref?: string;
}) {
  const dotClassName =
    item.status === "not_needed"
      ? "border border-dashed border-hairline-strong"
      : item.has_gap
        ? "border-2 border-amber-deep bg-amber-soft"
        : "bg-muted";

  return (
    <li className="flex items-center gap-2.5 py-2">
      <span
        aria-hidden="true"
        className={`inline-flex h-[14px] w-[14px] shrink-0 rounded-full ${dotClassName}`}
      />
      <span className="min-w-0 flex-1 truncate text-read text-ink">
        {item.name}
        {context && (
          <span className="ml-1.5 text-aside text-faint">· {context}</span>
        )}
      </span>
      <span
        className={`shrink-0 text-aside ${item.has_gap ? "text-amber-deep" : "text-faint"}`}
      >
        {coverageLabel(item)}
      </span>
      {signInHref && item.committed === 0 && item.has_gap && (
        <Link href={signInHref} className="shrink-0 text-[13px] font-medium text-pine underline">
          Sign in to take this on
        </Link>
      )}
      <span className="sr-only">
        {item.has_gap
          ? `not yet ${packedAdj}`
          : item.status === "not_needed"
            ? "not needed"
            : "covered"}
      </span>
    </li>
  );
}
