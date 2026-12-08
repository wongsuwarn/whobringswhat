import { SubmitButton } from "@/components/SubmitButton";
import { updateDinnerDetailsAction } from "@/app/trips/[tripId]/dinner-actions";

export function DinnerDetailsForm({
  tripId,
  idea,
  venue,
  venueNotes,
  ovenCount,
  maxHeadcount,
  startDate,
  startTime,
  returnTo,
}: {
  tripId: string;
  idea: string;
  venue: string;
  venueNotes: string;
  ovenCount: number;
  maxHeadcount: number | null;
  startDate: string | null;
  startTime: string | null;
  returnTo: string;
}) {
  const field =
    "mt-1 w-full rounded-lg border border-field bg-surface px-3 py-2 text-[14px]";
  return (
    <details className="mt-8 border-t border-hairline-strong">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-muted marker:text-faint hover:text-ink">
        <span className="stencil shrink-0 whitespace-nowrap text-faint">For the host</span>
        <span>Date, place, oven space and the guest limit</span>
      </summary>
      <form
        action={updateDinnerDetailsAction}
        className="mt-1 grid gap-3 border border-hairline-strong bg-surface p-4 sm:grid-cols-2"
      >
        <input type="hidden" name="trip_id" value={tripId} />
        <input type="hidden" name="return_to" value={returnTo} />
        <label className="text-[13px] font-medium text-ink">
          The occasion
          <input name="idea" defaultValue={idea} required className={field} />
        </label>
        <label className="text-[13px] font-medium text-ink">
          Venue
          <input name="venue" defaultValue={venue} required className={field} />
        </label>
        <label className="text-[13px] font-medium text-ink">
          Date
          <input type="date" name="start_date" defaultValue={startDate ?? ""} className={field} />
          <span className="mt-1 block font-normal text-faint">Clear it to leave the date to be decided.</span>
        </label>
        <label className="text-[13px] font-medium text-ink">
          Time
          <input type="time" name="start_time" defaultValue={startTime?.slice(0, 5) ?? ""} className={field} />
        </label>
        <label className="text-[13px] font-medium text-ink">
          Guest limit
          <input
            type="number"
            name="max_headcount"
            min={1}
            defaultValue={maxHeadcount ?? ""}
            placeholder="No cap"
            className={field}
          />
        </label>
        <label className="text-[13px] font-medium text-ink sm:col-span-2">
          Venue notes
          <textarea name="venue_notes" rows={3} defaultValue={venueNotes} className={field} />
          <span className="mt-1 block font-normal text-faint">Parking, buzzer, which door.</span>
        </label>
        <label className="text-[13px] font-medium text-ink">
          Ovens at the venue
          <input type="number" name="oven_count" min={0} defaultValue={ovenCount} className={field} />
        </label>
        <SubmitButton className="self-start min-h-11 rounded-full bg-pine px-5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep sm:col-span-2">
          Save the details
        </SubmitButton>
      </form>
    </details>
  );
}
