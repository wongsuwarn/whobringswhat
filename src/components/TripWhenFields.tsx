import type { DatePrecision } from "@/types/models";

/**
 * "When?" — exact dates, a month, or just a year.
 *
 * The three modes are radios that appear before their panels, so a plain CSS
 * sibling selector (`peer-checked/…`) does the showing and hiding. No
 * JavaScript, matching the rest of the app: the form still works with scripts
 * off, and whichever fields the chosen mode reveals are the ones the server
 * reads.
 *
 * Every class here is spelled out rather than built from a variable —
 * Tailwind only emits utilities it can see literally in the source, so a
 * `peer-checked/${name}` template would compile to nothing.
 *
 * `idPrefix` keeps the radio ids unique when more than one of these appears
 * on a page.
 */
export function TripWhenFields({
  idPrefix = "when",
  precision = "day",
  startDate = "",
  endDate = "",
}: {
  idPrefix?: string;
  precision?: DatePrecision;
  startDate?: string;
  endDate?: string;
}) {
  const field =
    "rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] placeholder:text-faint focus:border-pine focus:outline-none";
  // The tabs are siblings of the radios, not children of a wrapper — a
  // sibling selector can't reach into a wrapper, so the whole fieldset is a
  // 3-column grid and the tabs simply occupy one column each.
  // The checked state repeats itself under `hover:` on purpose: the cursor is
  // still over a tab the instant you click it, and a bare `hover:text-pine`
  // otherwise wins the cascade and paints pine text onto the pine background.
  const tab =
    "cursor-pointer border-y border-hairline-strong bg-surface px-3 py-2 text-center text-[13px] font-medium text-muted transition-colors hover:text-pine";

  // A month/year trip stores the first of the period, so the controls can be
  // pre-filled straight from the stored span.
  const anchorMonth = startDate ? startDate.slice(0, 7) : "";
  const anchorYear = startDate ? startDate.slice(0, 4) : "";
  const thisYear = new Date().getFullYear();

  return (
    <fieldset className="grid grid-cols-3 gap-y-2">
      <legend className="stencil mb-1 text-faint">When</legend>

      {/* Radios first, so the panels below can be styled off them. */}
      <input
        type="radio"
        id={`${idPrefix}-day`}
        name="date_precision"
        value="day"
        defaultChecked={precision === "day"}
        className="peer/day sr-only"
      />
      <input
        type="radio"
        id={`${idPrefix}-month`}
        name="date_precision"
        value="month"
        defaultChecked={precision === "month"}
        className="peer/mon sr-only"
      />
      <input
        type="radio"
        id={`${idPrefix}-year`}
        name="date_precision"
        value="year"
        defaultChecked={precision === "year"}
        className="peer/yr sr-only"
      />

      <label
        htmlFor={`${idPrefix}-day`}
        className={`${tab} rounded-l-xl border-l peer-checked/day:border-pine peer-checked/day:bg-pine peer-checked/day:text-white peer-checked/day:hover:text-white`}
      >
        Exact dates
      </label>
      <label
        htmlFor={`${idPrefix}-month`}
        className={`${tab} border-l peer-checked/mon:border-pine peer-checked/mon:bg-pine peer-checked/mon:text-white peer-checked/mon:hover:text-white`}
      >
        A month
      </label>
      <label
        htmlFor={`${idPrefix}-year`}
        className={`${tab} rounded-r-xl border-x peer-checked/yr:border-pine peer-checked/yr:bg-pine peer-checked/yr:text-white peer-checked/yr:hover:text-white`}
      >
        Just the year
      </label>

      <div className="col-span-3 hidden gap-3 peer-checked/day:flex">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="stencil text-faint">Start</span>
          <input
            type="date"
            name="start_date"
            defaultValue={precision === "day" ? startDate : ""}
            className={field}
          />
        </label>
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="stencil text-faint">End</span>
          <input
            type="date"
            name="end_date"
            defaultValue={precision === "day" ? endDate : ""}
            className={field}
          />
        </label>
      </div>

      <label className="col-span-3 hidden flex-col gap-1.5 peer-checked/mon:flex">
        <span className="stencil text-faint">Month</span>
        <input
          type="month"
          name="when_month"
          defaultValue={precision === "month" ? anchorMonth : ""}
          className={field}
        />
      </label>

      <label className="col-span-3 hidden flex-col gap-1.5 peer-checked/yr:flex">
        <span className="stencil text-faint">Year</span>
        <input
          type="number"
          name="when_year"
          min={thisYear}
          max={thisYear + 20}
          step={1}
          placeholder={String(thisYear + 1)}
          defaultValue={precision === "year" ? anchorYear : ""}
          className={`${field} w-32`}
        />
      </label>

      <p className="col-span-3 hidden text-[12.5px] text-muted peer-checked/mon:block peer-checked/yr:block">
        Good enough to start a list against — pin the exact dates whenever
        they&apos;re settled.
      </p>
    </fieldset>
  );
}
