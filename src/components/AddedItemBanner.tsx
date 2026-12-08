"use client";

import { useEffect, useRef, useState } from "react";
import { EnhancedForm } from "@/components/EnhancedForm";
import { useTripStore } from "@/components/TripStoreProvider";
import { unclaimItemAction } from "@/app/trips/[tripId]/lists/[listId]/actions";

const DISMISS_MS = 8000;
const FLASH_RESET_MS = 1300;

/**
 * "Added <name>" confirmation for the quick-add bar (`AddItemForm`) — the
 * server-rendered baseline that satisfies the no-JS invariant on its own:
 * `addItemAction` redirects with `?added=<name>&added_id=<id>` on success,
 * and this renders straight from those props with no client behaviour
 * required. With JS, it auto-dismisses after a while and strips both params
 * via `history.replaceState` (same "flip, then time out" idiom as
 * `InviteLink.tsx`, minus the state living in this component instead of a
 * click handler) so refreshing the page doesn't re-show a stale
 * confirmation.
 *
 * When `addedId` is present the item's name is a link to `#item-row-<id>`
 * (`ItemRow`'s own root element carries that id) — a plain fragment link, so
 * even without JS clicking it does a native jump to the row. With JS the
 * click is intercepted to scroll smoothly and flash the row twice instead
 * (`.animate-item-row-flash`, globals.css) via `applyFlash`. If the row
 * isn't in the DOM (filtered out by search/category/grouping, or on a
 * different page than what's currently rendered), the click quietly does
 * nothing beyond whatever the native fragment jump would already do — no
 * crash, no explanation; an accepted v1 fallback.
 *
 * `AddItemForm` renders this keyed on `added` — a second add while the
 * banner is still showing needs a fresh timer and fresh visible=true for
 * the new name, and remounting on key change gets both for free instead of
 * calling setState synchronously inside the effect.
 *
 * `addedClaimId` names quick-add's silent self-claim (adversarial UX audit
 * F-08, 2026-08-02): quick-add always self-claims the new item as a
 * commitment with no visible sign of it (AGENTS.md's "assign_to dropdown
 * was removed from quick-add entirely" — 99% of adds mean "I'm bringing
 * it"). The other case — someone flagging a gap without meaning to sign
 * themselves up for it — got silently claimed anyway; the captain kept that
 * default but wants it named here, with an easy undo. The undo reuses the
 * existing `unclaimItemAction`/`unclaim` tick path (`EnhancedForm`, same
 * mechanism as every other instant-feel control in this file's tree) rather
 * than a new RPC — a plain POST with JS off (page reload back to `returnTo`
 * is an accepted fallback there), an optimistic instant unclaim with JS on.
 */
export function AddedItemBanner({
  added,
  addedId,
  addedClaimId,
  returnTo,
}: {
  added?: string;
  addedId?: string;
  addedClaimId?: string;
  /** Where the undo form's fallback POST lands — same `returnTo` the
   * surrounding `AddItemForm` was given. */
  returnTo?: string;
}) {
  const store = useTripStore();
  const [visible, setVisible] = useState(Boolean(added));
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Whether the self-claim is still there to undo — read off the live store
  // rather than a local flag set from the Undo button's own click handler:
  // a `setState` in a `type="submit"` button's `onClick` can unmount the
  // enclosing `<form>` (this block is conditional on that state) before the
  // browser's own "submit" event fires, silently swallowing the click before
  // `EnhancedForm` ever dispatches the unclaim (found live — the click
  // visibly hid the note but never issued the RPC). Deriving from the store
  // means the note only disappears once the unclaim has actually applied
  // (optimistically or for real), and reflects an unclaim made any other
  // way (e.g. from the item sheet) too. If the item hasn't reached the store
  // yet (a documented staleness window right after add, AGENTS.md's
  // "self-claim quick-add staleness saga"), assume the claim is still there
  // — it was just made.
  const item = addedId
    ? store.lists.flatMap((list) => list.items).find((it) => it.id === addedId)
    : undefined;
  const selfClaimActive = Boolean(
    addedId && addedClaimId && (!item || item.claims.some((c) => c.id === addedClaimId)),
  );

  useEffect(() => {
    if (!added) return;

    const url = new URL(window.location.href);
    url.searchParams.delete("added");
    url.searchParams.delete("added_id");
    url.searchParams.delete("added_claim_id");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);

    const timer = setTimeout(() => setVisible(false), DISMISS_MS);
    return () => clearTimeout(timer);
  }, [added]);

  useEffect(() => {
    return () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    };
  }, []);

  if (!added || !visible) return null;

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!addedId) return;
    e.preventDefault();

    const row = document.getElementById(`item-row-${addedId}`);
    if (!row) return;

    row.scrollIntoView({ behavior: "smooth", block: "center" });

    // Restart the animation on a repeat click while a previous flash is
    // still mid-flight — removing then re-adding the class on the next
    // frame forces the browser to replay it from the start.
    row.classList.remove("animate-item-row-flash");
    if (flashTimer.current) clearTimeout(flashTimer.current);
    requestAnimationFrame(() => {
      row.classList.add("animate-item-row-flash");
    });
    flashTimer.current = setTimeout(() => {
      row.classList.remove("animate-item-row-flash");
    }, FLASH_RESET_MS);
  };

  return (
    <div
      aria-live="polite"
      className="mt-3 flex flex-wrap items-baseline gap-x-1 gap-y-0.5 rounded-lg bg-ok-soft px-3 py-2 text-[13px] text-ok-deep"
    >
      {/* A `<form>` (rendered by EnhancedForm below) can't sit inside this
          span — a <p> auto-closes around flow content like <form>, and even
          a <span> isn't a valid ancestor for one — so the undo form is a
          sibling of this span, not nested inside it. */}
      <span>
        Added{" "}
        {addedId ? (
          <a
            href={`#item-row-${addedId}`}
            onClick={handleClick}
            className="underline decoration-dotted underline-offset-2 hover:decoration-solid"
          >
            {added}
          </a>
        ) : (
          added
        )}
        {selfClaimActive && " — you're bringing it."}
      </span>
      {selfClaimActive && addedId && addedClaimId && (
        <EnhancedForm
          action={unclaimItemAction}
          intent={{ kind: "unclaim", itemId: addedId, claimId: addedClaimId, label: "Undo" }}
          self={null}
          className="inline"
        >
          <input type="hidden" name="claim_id" value={addedClaimId} />
          <input type="hidden" name="return_to" value={returnTo ?? ""} />
          <button
            type="submit"
            className="underline decoration-dotted underline-offset-2 hover:decoration-solid"
          >
            Undo
          </button>
        </EnhancedForm>
      )}
    </div>
  );
}
