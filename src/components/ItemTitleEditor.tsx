"use client";

import Link from "next/link";
import { updateItemAction } from "@/app/trips/[tripId]/lists/[listId]/actions";
import { useSheet } from "@/components/SheetProvider";
import { PencilIcon, XIcon } from "@/components/icons";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * The item sheet's name + notes editor — same inline pencil-toggle shape as
 * `TripTitle.tsx`'s trip rename and the list page's `?rename=1` form, folded
 * into the sheet in place of the old standalone `/edit` page (captain
 * feedback 2026-08-02: category already has its own "Edit details" chips,
 * so the only things this needs to cover are name and notes).
 *
 * `editing` is a plain prop, not local state — URL-driven via
 * `?edit_item=<id>`, the same shape `?item=<id>` already uses for the sheet
 * itself (`SheetProvider`'s `editingItemId`/`openEdit`/`closeEdit`), seeded
 * from `searchParams` on a direct/no-JS load and kept in sync client-side
 * via `pushState`/`popstate`. There is no longer a standalone `/edit` page
 * to fall back to, so this form itself *is* the no-JS path — it must be
 * reachable by a real link, not only a client `useState` toggle (an earlier
 * version of this component got that wrong: a `useState` toggle with the
 * `/edit` page gone left no way to reach the form with JavaScript off).
 * `ItemSheet.tsx` itself still stays hookless — `editing`/`editHref`/
 * `cancelHref` are computed by `ItemSheetSlot`/the page and threaded
 * through as plain props.
 *
 * Owns the whole name row (name, quantity control, pencil) and the notes
 * line beneath it, since the "is the form open" state has to gate both at
 * once — `quantityControl` is a server-rendered node (QuantityStepper/
 * UnsetQuantityControl, already composing `EnhancedForm` client children)
 * passed straight through as a prop, same pattern `EnhancedForm` itself
 * already uses for its own `hidden` field bundle. Still a client island
 * (`useSheet()`) so the pencil/Cancel links intercept to the same
 * pushState mechanism the sheet's own open/close already uses — without
 * that, toggling the editor would cost a full page re-render the way the
 * old `move_item` reorder arrows and pre-client `GroupToggle` used to.
 */
export function ItemTitleEditor({
  tripId,
  listId,
  itemId,
  name,
  category,
  notes,
  canWrite,
  quantityControl,
  editing,
  editHref,
  cancelHref,
}: {
  tripId: string;
  listId: string;
  itemId: string;
  name: string;
  category: string | null;
  notes: string | null;
  canWrite: boolean;
  quantityControl: React.ReactNode;
  /** Whether this item's name/notes form is the one currently open. */
  editing: boolean;
  /** `?item=<id>&edit_item=<id>` — opens the editor. */
  editHref: string;
  /** The sheet's plain `?item=<id>` URL — closes the editor (and doubles
   * as the form's own `return_to`, so Save lands back on the closed
   * sheet). */
  cancelHref: string;
}) {
  const sheet = useSheet();

  if (editing) {
    return (
      <form action={updateItemAction} className="flex flex-col gap-2">
        <input type="hidden" name="trip_id" value={tripId} />
        <input type="hidden" name="list_id" value={listId} />
        <input type="hidden" name="item_id" value={itemId} />
        <input type="hidden" name="return_to" value={cancelHref} />
        {/* Category lives in its own "Edit details" chips — carry it through
            unchanged rather than let this form silently clear it. */}
        <input type="hidden" name="category" value={category ?? ""} />
        <div className="flex flex-wrap items-center gap-2">
          <input
            name="name"
            autoFocus
            required
            defaultValue={name}
            aria-label="Item name"
            className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[20px] font-bold text-ink focus:border-pine focus:outline-none"
          />
          <SubmitButton className="stencil shrink-0 rounded-lg border border-pine bg-pine px-3 py-2 text-white transition-colors">
            Save
          </SubmitButton>
          <Link
            href={cancelHref}
            onClick={(e) => {
              if (!sheet) return;
              e.preventDefault();
              sheet.closeEdit(cancelHref);
            }}
            aria-label="Cancel"
            title="Cancel"
            className="shrink-0 rounded-lg p-2 text-faint transition-colors hover:text-ink"
          >
            <XIcon className="h-4 w-4" />
          </Link>
        </div>
        <textarea
          name="notes"
          defaultValue={notes ?? ""}
          placeholder="Notes"
          rows={2}
          className="w-full rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-ink placeholder:text-faint focus:border-pine focus:outline-none"
        />
      </form>
    );
  }

  return (
    <>
      <h2 className="text-[26px] font-bold leading-tight text-ink">
        {name}
        {canWrite && (
          <Link
            href={editHref}
            onClick={(e) => {
              if (!sheet) return;
              e.preventDefault();
              sheet.openEdit(itemId, editHref);
            }}
            aria-label="Edit name and notes"
            title="Edit name & notes"
            className="ml-[7px] -mr-[3px] -mt-[3px] -mb-[3px] inline-flex translate-y-[-2px] items-center align-middle p-[3px] text-faint transition-colors hover:text-pine"
          >
            <PencilIcon className="h-[18px] w-[18px]" />
          </Link>
        )}
        {quantityControl}
      </h2>
      {notes && <p className="mt-0.5 text-[13px] text-muted">{notes}</p>}
    </>
  );
}
