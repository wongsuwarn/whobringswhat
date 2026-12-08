/**
 * "When?" for an event — a single day, and optionally a time.
 *
 * An event is a day everyone comes to; a thing that runs over nights is a trip,
 * so events don't get the start/end/month/year machinery that TripWhenFields
 * offers. Just one date (leave it blank for "day TBC") and an optional time.
 * date_precision is always 'day' — carried in a hidden field so the same server
 * action reads it. The single date is mirrored into end_date by the action.
 *
 * No JavaScript, matching the rest of the app.
 */
export function EventWhenFields({
  idPrefix = "event-when",
  startDate = "",
  startTime = "",
}: {
  idPrefix?: string;
  startDate?: string;
  startTime?: string;
}) {
  const field =
    "rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] placeholder:text-faint focus:border-pine focus:outline-none";

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="stencil mb-1 text-faint">When</legend>
      <input type="hidden" name="date_precision" value="day" />
      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="stencil text-faint">Date</span>
          <input
            type="date"
            id={`${idPrefix}-date`}
            name="start_date"
            defaultValue={startDate}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">Time</span>
          <input
            type="time"
            id={`${idPrefix}-time`}
            name="start_time"
            defaultValue={startTime}
            className={`${field} w-36`}
          />
        </label>
      </div>
    </fieldset>
  );
}
