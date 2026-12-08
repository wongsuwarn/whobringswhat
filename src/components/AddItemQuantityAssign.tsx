/**
 * Quick-add's quantity field, always submitted as the adder's own claim.
 *
 * Captain decision (2026-08-02): quick-add is used 99% of the time to mean
 * "I'm adding this and I'll bring it" — the old visible "Who's bringing it"
 * dropdown (assign to self / someone else / nobody yet) was friction for the
 * common case. Quick-add now ALWAYS behaves as if the adder is self-assigning
 * — the hidden `assign_to` field is unconditionally the current member, with
 * no visible choice. Handing an item to someone else, or stating a real
 * group-needed target with nobody assigned, moved entirely to the item
 * sheet's existing "Hand it to someone else" and "Set a number"/"Not sure how
 * many" controls (opened after adding) — see AGENTS.md.
 *
 * `addItemAction` already routes a typed quantity to the adder's own claim
 * whenever `assign_to` is set (`resolveAddItemQuantity` in `src/lib/items.ts`)
 * — this component just makes that unconditional instead of dropdown-driven.
 *
 * The visible "Qty" label renders here, directly above the input, so it
 * cannot drift over another column (`wpt-quickadd-qty-align-fix`, following
 * #199). On narrow screens AddItemForm keeps this whole field inside its
 * optional Details disclosure; at `sm:` it remains the same inline desktop
 * column. The input still carries `aria-label`/`title` for its accessible
 * name, since the visible label isn't a `<label for>`.
 */
export function AddItemQuantityAssign({
  isGroupTrip,
  currentMemberId,
  addQuantityParam,
  force = false,
  label = "Qty",
}: {
  isGroupTrip: boolean;
  currentMemberId: string | null;
  addQuantityParam?: string;
  /** Dinners ask for portions even before a second packer has joined. */
  force?: boolean;
  label?: string;
}) {
  if (!isGroupTrip && !force) return null;

  return (
    <div className="shrink-0">
      <span className="block text-[11px] font-normal uppercase tracking-wide text-faint">
        {label}
      </span>
      <input
        type="number"
        name="quantity_needed"
        min={1}
        defaultValue={addQuantityParam ?? 1}
        aria-label={label}
        title={label}
        className="mt-0.5 block w-14 rounded-lg border border-hairline-strong bg-surface px-2 py-2 text-[14px] focus:border-pine focus:outline-none"
      />
      {currentMemberId && (
        <input type="hidden" name="assign_to" value={currentMemberId} />
      )}
    </div>
  );
}
