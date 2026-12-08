import { acceptGearSuggestionAction } from "@/app/trips/[tripId]/actions";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * One "add this gear to a list" row — a form that routes through
 * `accept_gear_suggestion` (find-or-create the item, claim it for the member).
 * Shared by two callers with different shapes, so it takes already-resolved
 * scalars rather than a `PersonGear | GearSuggestion` union (the two types name
 * the gear id differently and only one carries a suggested list):
 *
 * - the trip-tab "Usually brought" widget — crew suggestions, where `listId`
 *   is the RPC's guessed list (may be empty) and the button is `disabled` when
 *   there's nowhere to put it;
 * - the list-page gear picker — the caller always passes the concrete list it's
 *   sitting on, so the button is never disabled.
 *
 * `label` is the fully-composed line ("Callum usually brings the tent", or a
 * shelf item's name + category/usage) so each caller keeps its own wording.
 */
export function GearSuggestionRow({
  tripId,
  personGearId,
  memberId,
  listId,
  returnTo,
  label,
  disabled = false,
}: {
  tripId: string;
  personGearId: string;
  memberId: string;
  /** Concrete target list; the crew widget may pass "" and set `disabled`. */
  listId: string;
  returnTo?: string;
  label: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <form
      action={acceptGearSuggestionAction}
      className="flex items-center justify-between gap-3 border-b border-hairline px-3.5 py-2.5 last:border-0"
    >
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="person_gear_id" value={personGearId} />
      <input type="hidden" name="trip_member_id" value={memberId} />
      <input type="hidden" name="list_id" value={listId} />
      {returnTo && <input type="hidden" name="return_to" value={returnTo} />}
      <span className="min-w-0 flex-1 text-[13.5px] text-muted">{label}</span>
      <SubmitButton
        disabled={disabled}
        className="shrink-0 rounded-lg bg-pine px-3 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-pine-deep disabled:opacity-40"
      >
        Add it
      </SubmitButton>
    </form>
  );
}
