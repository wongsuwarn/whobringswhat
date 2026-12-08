"use client";

import { useRef } from "react";
import { useTripStore, type SelfMember, type TickIntent } from "@/components/TripStoreProvider";

/**
 * The hidden field name for every intent kind whose rendered `value` is
 * derived from the item's own live state (a toggle, not a fixed literal) —
 * only these are at risk of the DOM-hasn't-committed-yet race the fallback
 * POST works around below. Chips (for_member/category) and one-shot actions
 * (claim/unclaim/accept_offer/assign/claim_quantity) render a fixed literal
 * per form instance instead, so they're absent here on purpose.
 */
const TOGGLE_FIELD_NAME: Partial<Record<TickIntent["kind"], string>> = {
  status: "status",
  charge: "charge_state",
  pack_last: "pack_last",
  to_buy: "to_buy",
  is_gear: "is_gear",
  // Each chip's hidden field carries the *resulting* whole tag set
  // (comma-joined), which is live-derived from the item's current
  // `dietary_tags` — same race as the toggle fields above.
  dietary_tags: "dietary_tags",
  // The stepper's hidden field is a fixed literal per form instance
  // (`needed - 1` / `needed + 1`), but `needed` is itself live — an
  // optimistic apply re-renders the still-mounted form with the new
  // `needed` before the fallback POST fires, recomputing the hidden value
  // out from under the click that was actually made. Same race as the
  // toggle fields above.
  quantity: "quantity_needed",
};

/**
 * `claim`'s "how many will you bring?" select and `claim_quantity`'s
 * "Update" select can be changed by the user after this component last
 * rendered — read the live selection out of the form at submit time so the
 * optimistic guess (and the RPC call) reflect what's actually on screen,
 * not whatever quantity `intent` happened to be built with.
 */
function resolveLiveIntent(intent: TickIntent, form: HTMLFormElement): TickIntent {
  if (intent.kind !== "claim" && intent.kind !== "claim_quantity") return intent;
  const raw = form.elements.namedItem("quantity");
  const value = raw instanceof HTMLSelectElement || raw instanceof HTMLInputElement ? raw.value : "";
  const quantity = Number.parseInt(value, 10);
  if (!Number.isFinite(quantity) || quantity <= 0) return intent;
  return intent.kind === "claim"
    ? { ...intent, quantity }
    : { ...intent, value: String(quantity) };
}

/**
 * Progressive enhancement around a Tier-1 server-action form (report §3.4).
 * Generalizes `OfflineTickForm` into the mechanism the design report
 * describes — used for both the list page's tick and Mine's tick/charge
 * rows, so `OfflineTickForm` doesn't exist as a separate, parallel wrapper
 * anymore.
 *
 * - JS off: React never attaches the handler. The browser does what the
 *   markup says — a plain POST to the server action, unchanged.
 * - JS on but not yet hydrated (`!store.ready`): falls through to the same
 *   plain POST rather than silently doing nothing.
 * - JS on: `preventDefault()`, paint an optimistic guess, dispatch the same
 *   RPC the server action calls, on the user's own session. On failure,
 *   undo the guess and `requestSubmit()` for real, so the server path's
 *   `?error=` redirect (`tryAction`) still handles it — no second error
 *   implementation.
 * - Offline: one branch of `store.dispatch` (report §1.4) — queues and
 *   stays optimistic, same as today's `OfflineTickForm`.
 */
export function EnhancedForm({
  action,
  intent,
  self,
  className,
  children,
  showQueuedBadge = false,
  "aria-hidden": ariaHidden,
}: {
  action: (formData: FormData) => void | Promise<void>;
  intent: TickIntent;
  /** The caller's own trip-member identity, for the optimistic claim chip. */
  self: SelfMember | null;
  className?: string;
  children: React.ReactNode;
  /** Replace children with a "saved · will sync" row while queued offline —
   * `OfflineTickForm`'s old behavior, opt-in since the list page's tick
   * never had it. */
  showQueuedBadge?: boolean;
  /** Passed straight to the `<form>` — for a control that's mounted only to
   * reserve layout space (e.g. an ineligible `QuickClaimButton` slot) and
   * must stay out of the accessibility tree despite being visually present. */
  "aria-hidden"?: boolean;
}) {
  const store = useTripStore();
  const queued = store.isQueued(intent.itemId, intent.kind);
  // `form.requestSubmit()` on failure re-fires this same `onSubmit` handler
  // — the browser doesn't distinguish a JS-triggered resubmit from a user
  // click — so without this flag the fallback POST would be re-intercepted
  // and retried forever against a failing RPC. Set right before
  // `requestSubmit()`, consumed (and cleared) on the very next submit.
  const bypassRef = useRef(false);

  return (
    <form
      action={action}
      className={className}
      aria-hidden={ariaHidden}
      onSubmit={(e) => {
        if (bypassRef.current) {
          bypassRef.current = false;
          return;
        }
        if (!store.ready) return;
        e.preventDefault();
        const form = e.currentTarget; // capture before any await

        // A couple of controls (claim's quantity select, claim_quantity's
        // "Update" select) let the user change a value in the DOM after
        // this component last rendered — read the live selection at submit
        // time rather than trusting whatever `intent` was built with.
        const resolvedIntent = resolveLiveIntent(intent, form);

        const undo = store.applyOptimistic(resolvedIntent, self);
        store.dispatch(resolvedIntent, self).catch(() => {
          undo();
          // `undo()`'s `setLists` hasn't committed to the DOM yet at this
          // point (React batches it past this synchronous handler), so a
          // hidden field whose `value` is driven by the item's live,
          // still-optimistic state — status/charge_state/pack_last/is_gear —
          // would submit the *next* toggle rather than the originally
          // intended one. Force it back to what this interaction actually
          // meant before the real POST reads the form.
          const fieldName = TOGGLE_FIELD_NAME[resolvedIntent.kind];
          if (fieldName && "value" in resolvedIntent) {
            const field = form.elements.namedItem(fieldName);
            if (field instanceof HTMLInputElement) field.value = resolvedIntent.value;
          }
          bypassRef.current = true;
          form.requestSubmit();
        });
      }}
    >
      {queued && showQueuedBadge ? (
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-[13.5px] text-muted">{intent.label}</span>
          <span className="stencil shrink-0 rounded-full bg-hairline/70 px-2 py-0.5 text-muted">
            saved · will sync
          </span>
        </div>
      ) : (
        children
      )}
    </form>
  );
}
