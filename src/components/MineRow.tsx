"use client";

import { EnhancedForm } from "@/components/EnhancedForm";
import { StoreItem } from "@/components/StoreItem";
import type { SelfMember } from "@/components/TripStoreProvider";
import { SubmitButton } from "@/components/SubmitButton";
import type { ItemWithClaims } from "@/types/models";
import { setItemStatusAction } from "@/app/trips/[tripId]/lists/[listId]/actions";

export function BoltIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <path d="M11 2L4 11h4.5L9 18l7-9h-4.5z" fill="currentColor" />
    </svg>
  );
}

interface MineRowProps {
  item: ItemWithClaims;
  viewingId: string;
  canTick: boolean;
  /** This viewer's own trip-member identity, when they can tick — needed to
   * paint the "packing implies claiming" chip optimistically. Null when
   * `!canTick` (viewing someone else's plate). */
  self: SelfMember | null;
  returnTo: string;
  isGroupTrip: boolean;
  /** "packed" — this outing's word for done, same for trip and event. */
  packedAdj: string;
}

/**
 * A big tick target and nothing else. Ticking an item here marks it packed;
 * ticking a packed one un-packs it (back to claimed). The claim survives
 * either way — this screen never changes who's bringing what.
 *
 * A client component (rather than a plain function called from the server
 * page, the way it used to live inline in `mine/page.tsx`) because it wraps
 * itself in `StoreItem`, which takes a function child — not serializable
 * across the server/client boundary, so the wrapping has to happen from
 * inside a client tree, not from `MinePage`'s server-rendered JSX.
 */
export function MineRow(props: MineRowProps) {
  return (
    <StoreItem item={props.item}>
      {(liveItem) => <MineRowInner {...props} item={liveItem} />}
    </StoreItem>
  );
}

function MineRowInner({
  item,
  viewingId,
  canTick,
  self,
  returnTo,
  isGroupTrip,
  packedAdj,
}: MineRowProps) {
  const packed = item.status === "packed";
  const myClaim = item.claims.find((c) => c.trip_member_id === viewingId);
  const isOffer = myClaim?.kind === "offer";
  const qtyNote =
    !isGroupTrip || !myClaim
      ? null
      : item.quantity_needed !== null && item.quantity_needed > 1
        ? `${myClaim.quantity_claimed} of the ${item.quantity_needed}`
        : item.quantity_needed === null && myClaim.quantity_claimed > 1
          ? `Bringing ${myClaim.quantity_claimed}`
          : null;

  const mark = packed ? (
    <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-ok text-white">
      <svg viewBox="0 0 20 20" className="h-3 w-3" aria-hidden="true">
        <path
          d="M5 10.5l3.2 3.2L15 7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  ) : (
    <span
      className={`inline-block h-[22px] w-[22px] shrink-0 rounded-full border-2 border-hairline-strong ${isOffer ? "border-dashed" : ""}`}
    />
  );

  const body = (
    <>
      {mark}
      <span className="min-w-0 flex-1 text-left">
        <span
          className={`block truncate text-[15px] font-medium ${packed ? "text-faint" : "text-ink"}`}
        >
          {item.name}
          {qtyNote && (
            <span className="stencil ml-2 align-middle text-faint">
              {qtyNote}
            </span>
          )}
        </span>
        {(item.notes || isOffer) && (
          <span className="block truncate text-[12.5px] text-muted">
            {isOffer ? "Your spare — on offer to the group" : item.notes}
          </span>
        )}
      </span>
      {item.to_buy && !packed && (
        <span className="shrink-0 rounded-full bg-amber-soft px-2 py-0.5 text-[11.5px] font-semibold text-amber-deep">
          to buy
        </span>
      )}
      {item.charge_state === "needs_charge" && (
        <BoltIcon className="h-3.5 w-3.5 shrink-0 text-amber" />
      )}
    </>
  );

  if (!canTick) {
    return (
      <li className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-0">
        {body}
      </li>
    );
  }

  return (
    <li className="border-b border-hairline last:border-0">
      <EnhancedForm
        action={setItemStatusAction}
        intent={{
          kind: "status",
          itemId: item.id,
          value: packed ? "claimed" : "packed",
          label: `${item.name} — ${packed ? `not ${packedAdj}` : packedAdj}`,
        }}
        self={self}
        showQueuedBadge
      >
        <input type="hidden" name="item_id" value={item.id} />
        <input type="hidden" name="return_to" value={returnTo} />
        <input
          type="hidden"
          name="status"
          value={packed ? "claimed" : "packed"}
        />
        <SubmitButton className="flex w-full items-center gap-3 px-4 py-3 transition-colors hover:bg-pine-soft/30">
          {body}
        </SubmitButton>
      </EnhancedForm>
    </li>
  );
}
