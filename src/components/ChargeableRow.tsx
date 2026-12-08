"use client";

import { EnhancedForm } from "@/components/EnhancedForm";
import { StoreItem } from "@/components/StoreItem";
import { BoltIcon } from "@/components/MineRow";
import type { SelfMember } from "@/components/TripStoreProvider";
import { SubmitButton } from "@/components/SubmitButton";
import type { ItemWithClaims } from "@/types/models";
import { setChargeStateAction } from "@/app/trips/[tripId]/lists/[listId]/actions";

/**
 * One row of the Mine tab's charge pile. A client component for the same
 * reason `MineRow` is — `StoreItem`'s function child isn't serializable
 * across the server/client boundary, so wrapping has to happen from inside
 * a client tree rather than `MinePage`'s server-rendered JSX.
 */
export function ChargeableRow({
  item,
  listName,
  canAct,
  self,
  returnTo,
}: {
  item: ItemWithClaims;
  listName: string | undefined;
  canAct: boolean;
  self: SelfMember | null;
  returnTo: string;
}) {
  return (
    <StoreItem item={item}>
      {(liveItem) => {
        const isFlat = liveItem.charge_state === "needs_charge";
        const row = (
          <>
            <BoltIcon
              className={`h-[18px] w-[18px] shrink-0 ${isFlat ? "text-amber" : "text-ok opacity-60"}`}
            />
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate text-[14.5px] font-medium text-ink">
                {liveItem.name}
              </span>
              <span className="block text-[12px] text-muted">{listName}</span>
            </span>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${
                isFlat ? "bg-amber-soft text-amber-deep" : "bg-ok-soft text-ok-deep"
              }`}
            >
              {isFlat ? "needs charging" : "charged"}
            </span>
          </>
        );
        return canAct ? (
          <EnhancedForm
            action={setChargeStateAction}
            intent={{
              kind: "charge",
              itemId: liveItem.id,
              value: isFlat ? "charged" : "needs_charge",
              label: `${liveItem.name} — ${isFlat ? "charged" : "needs charging"}`,
            }}
            self={self}
            showQueuedBadge
            className="border-b border-hairline last:border-0"
          >
            <input type="hidden" name="item_id" value={liveItem.id} />
            <input type="hidden" name="return_to" value={returnTo} />
            <input
              type="hidden"
              name="charge_state"
              value={isFlat ? "charged" : "needs_charge"}
            />
            <SubmitButton
              title={isFlat ? "Tap when it's charged" : "Tap if it's flat again"}
              className="flex w-full items-center gap-3 px-4 py-3 transition-colors hover:bg-pine-soft/30"
            >
              {row}
            </SubmitButton>
          </EnhancedForm>
        ) : (
          <div className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-0">
            {row}
          </div>
        );
      }}
    </StoreItem>
  );
}
