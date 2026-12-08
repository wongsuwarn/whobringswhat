"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { XIcon } from "@/components/icons";

/**
 * The tickable body of a template preview: every item starts selected, so the
 * common case is still one tap = add the lot, and trimming to a subset is
 * opt-in. The count and the Apply button recount as you go, which is why this
 * is a client island — the rest of the sheet stays server-rendered. With
 * JavaScript off the controlled checkboxes still render `checked`, so a plain
 * submit sends all of them: the old add-everything behaviour, degraded but
 * intact. The server action is passed in rather than imported (a "use server"
 * import doesn't hydrate cleanly here — same as NewGatheringForm).
 */
export type PickerItem = {
  id: string;
  name: string;
  quantity_needed: number;
  notes: string | null;
  category: string | null;
  pack_last: boolean;
  /** Already on the list by name — ticking it tops up quantity, not a twin. */
  willMerge: boolean;
};

export function TemplateItemPicker({
  items,
  tripId,
  listId,
  templateId,
  closeHref,
  action,
}: {
  items: PickerItem[];
  tripId: string;
  listId: string;
  templateId: string;
  closeHref: string;
  action: (formData: FormData) => void | Promise<void>;
}) {
  const [checked, setChecked] = useState<Set<string>>(
    () => new Set(items.map((i) => i.id)),
  );
  const allOn = checked.size === items.length;

  const toggle = (id: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectedAdd = items.filter(
    (i) => checked.has(i.id) && !i.willMerge,
  ).length;
  const selectedMerge = items.filter(
    (i) => checked.has(i.id) && i.willMerge,
  ).length;

  const label =
    selectedAdd > 0 && selectedMerge > 0
      ? `Add ${selectedAdd}, top up ${selectedMerge}`
      : selectedAdd > 0
        ? `Add ${selectedAdd} item${selectedAdd === 1 ? "" : "s"}`
        : selectedMerge > 0
          ? `Top up ${selectedMerge} quantit${selectedMerge === 1 ? "y" : "ies"}`
          : "Nothing selected";

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="stencil text-faint">
          {checked.size} of {items.length} selected
        </p>
        <button
          type="button"
          onClick={() =>
            setChecked(allOn ? new Set() : new Set(items.map((i) => i.id)))
          }
          className="stencil text-faint transition-colors hover:text-pine"
        >
          {allOn ? "Clear" : "Select all"}
        </button>
      </div>

      <form action={action} className="mt-3 flex flex-col gap-4">
        <input type="hidden" name="trip_id" value={tripId} />
        <input type="hidden" name="list_id" value={listId} />
        <input type="hidden" name="template_id" value={templateId} />

        <ul className="overflow-hidden rounded-xl border border-hairline">
          {items.map((item) => (
            <li key={item.id} className="border-b border-hairline last:border-0">
              <label className="flex cursor-pointer items-center gap-2.5 bg-surface px-3.5 py-2.5 text-[13.5px] transition-colors hover:bg-pine-soft/30">
                <input
                  type="checkbox"
                  name="item_ids"
                  value={item.id}
                  checked={checked.has(item.id)}
                  onChange={() => toggle(item.id)}
                  className="h-[15px] w-[15px] shrink-0 accent-pine"
                />
                <div className="min-w-0 flex-1">
                  <span className="text-ink">{item.name}</span>
                  {item.quantity_needed > 1 && (
                    <span className="stencil ml-1.5 text-faint">
                      ×{item.quantity_needed}
                    </span>
                  )}
                  {item.notes && (
                    <span className="block text-[11.5px] leading-snug text-muted">
                      {item.notes}
                    </span>
                  )}
                </div>
                {item.category && (
                  <span className="stencil shrink-0 text-faint">
                    {item.category}
                  </span>
                )}
                {item.pack_last && (
                  <span className="stencil shrink-0 rounded-full bg-amber-soft px-2 py-0.5 text-amber-deep">
                    Grab last
                  </span>
                )}
                {item.willMerge && (
                  <span
                    className="shrink-0 rounded-full bg-pine-soft px-2 py-0.5 text-[11px] font-medium text-pine-deep"
                    title="You already have this — its quantity will top up instead of duplicating"
                  >
                    Have it
                  </span>
                )}
              </label>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-end gap-2">
          <a
            href={closeHref}
            aria-label="Cancel"
            title="Cancel"
            className="rounded-lg border border-hairline-strong px-3 py-2.5 text-ink transition-colors hover:border-pine hover:text-pine"
          >
            <XIcon className="h-4 w-4" />
          </a>
          <SubmitButton
            disabled={checked.size === 0}
            className="rounded-lg bg-pine px-4 py-2.5 text-[14px] font-semibold text-white hover:bg-pine-deep"
          >
            {label}
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
