import type { ListTemplate, TemplateItem } from "@/types/models";
import { applyTemplateToListAction } from "@/app/trips/[tripId]/lists/[listId]/actions";
import { TemplateItemPicker } from "@/components/TemplateItemPicker";
import { templateProvenanceLine } from "@/lib/templates";

/**
 * What a template actually contains, before you commit to it — the empty
 * "Or start from one of these" list used to apply on a single click, fine
 * for a three-item nudge but not for a 26-item curated starter list you
 * can't see the shape of first.
 *
 * Same responsive shell as ItemSheet (bottom sheet on phones, right-hand
 * panel on desktop), driven by `?template=<id>` so it's linkable and
 * survives a refresh like every other sheet here.
 */
export function TemplatePreviewSheet({
  template,
  items,
  existingNames,
  tripId,
  listId,
  closeHref,
}: {
  template: ListTemplate;
  items: TemplateItem[];
  /** Lower-cased, trimmed names already on the list — what would top up
      rather than get added fresh. */
  existingNames: Set<string>;
  tripId: string;
  listId: string;
  closeHref: string;
}) {
  const mergeCount = items.filter((i) =>
    existingNames.has(i.name.trim().toLowerCase()),
  ).length;
  // willMerge is decided server-side (the client picker never sees the full
  // existingNames set — just a plain, serialisable flag per row).
  const pickerItems = items.map((i) => ({
    id: i.id,
    name: i.name,
    quantity_needed: i.quantity_needed,
    notes: i.notes,
    category: i.category,
    pack_last: i.pack_last,
    willMerge: existingNames.has(i.name.trim().toLowerCase()),
  }));

  return (
    <>
      <a
        href={closeHref}
        aria-label="Close"
        className="fixed inset-0 z-40 bg-ink/25 backdrop-blur-[1px]"
      />

      <div
        /* Kit List: same treatment as ItemSheet — the radius is already
           gone via --radius-2xl; the border goes to the strong rule so the
           panel's edge reads as a drawn line rather than a card seam. The
           shadow STAYS — the Kit List bans shadows on things sitting in the
           page's own flow, and an overlay isn't one. */
        className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t-2 border-hairline-strong bg-surface shadow-[0_-8px_40px_rgba(32,40,45,0.18)] sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[420px] sm:rounded-none sm:rounded-l-2xl sm:border-l-2 sm:border-t-0 sm:shadow-[-8px_0_40px_rgba(32,40,45,0.12)]"
        role="dialog"
        aria-label={template.name}
      >
        <div className="flex justify-center pt-2 sm:hidden">
          <span className="h-1 w-9 rounded-full bg-hairline-strong" />
        </div>

        <div className="flex flex-col gap-4 px-5 pb-8 pt-4">
          <div>
            {/* 24px, the same Hanken working-heading step as ItemSheet. */}
            <h2 className="text-[24px] font-bold leading-tight text-ink">
              {template.name}
            </h2>
            {template.description && (
              <p className="mt-1 text-[13px] leading-snug text-muted">
                {template.description}
              </p>
            )}
            {templateProvenanceLine(template) && (
              <p className="stencil mt-2 text-faint">
                {templateProvenanceLine(template)}
              </p>
            )}
            {template.errata && (
              <div className="mt-2 rounded-lg border border-hairline bg-canvas/60 px-3 py-2">
                <p className="stencil text-faint">
                  What they&rsquo;d do differently
                </p>
                <p className="mt-1 whitespace-pre-line text-[13px] leading-snug text-muted">
                  {template.errata}
                </p>
              </div>
            )}
            {mergeCount > 0 && (
              <p className="stencil mt-2 text-faint">
                {mergeCount} already on your list — ticking those tops up the
                quantity
              </p>
            )}
          </div>

          <TemplateItemPicker
            items={pickerItems}
            tripId={tripId}
            listId={listId}
            templateId={template.id}
            closeHref={closeHref}
            action={applyTemplateToListAction}
          />
        </div>
      </div>
    </>
  );
}
