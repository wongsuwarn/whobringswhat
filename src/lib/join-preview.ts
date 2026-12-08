import type { TripPreview, TripPreviewItem } from "@/lib/data/trips";

export interface PreviewItemWithContext {
  item: TripPreviewItem;
  listId: string;
  listName: string;
}

export function joinActivationSections(
  authenticated: boolean,
): readonly ("identity" | "preview")[] {
  return authenticated ? ["identity", "preview"] : ["preview"];
}

/** Three real gaps are enough proof before joining; the complete inventory
 * remains available in the adjacent native disclosure. */
export function representativePreviewItems(
  preview: TripPreview,
  limit = 3,
): PreviewItemWithContext[] {
  const all = preview.lists.flatMap((list) =>
    list.items.map((item) => ({
      item,
      listId: list.id,
      listName: list.name,
    })),
  );
  const gaps = all.filter(({ item }) => item.has_gap);
  return (gaps.length > 0 ? gaps : all).slice(0, limit);
}

export function previewItemCount(preview: TripPreview): number {
  return preview.lists.reduce((sum, list) => sum + list.items.length, 0);
}
