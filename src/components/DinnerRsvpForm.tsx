import { SubmitButton } from "@/components/SubmitButton";
import { setAttendanceAction } from "@/app/trips/[tripId]/dinner-actions";
import { DINNER_FULL_MESSAGE } from "@/lib/dinner";

export function DinnerRsvpForm({
  tripId,
  memberId,
  attendance,
  extraAdults,
  extraKids,
  full,
  returnTo,
}: {
  tripId: string;
  memberId: string;
  attendance: "in" | "probably" | null;
  extraAdults: number;
  extraKids: number;
  full: boolean;
  returnTo: string;
}) {
  const blocked = full && attendance !== "in";
  const pill =
    "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-field bg-surface px-4 text-[15px] text-ink transition-colors has-checked:border-pine has-checked:bg-pine-soft has-checked:font-medium has-disabled:cursor-not-allowed has-disabled:opacity-60";
  const number =
    "mt-1 block w-20 rounded-lg border border-field bg-surface px-2 py-2 text-[14px] tabular-nums";
  return (
    <form
      action={setAttendanceAction}
      className="mt-4 flex flex-col gap-3 border border-hairline-strong bg-surface px-4 pb-4 pt-3 sm:px-5"
    >
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="member_id" value={memberId} />
      <input type="hidden" name="return_to" value={returnTo} />
      <div className="flex items-baseline justify-between gap-3 border-b border-hairline pb-2">
        <h2 className="stencil text-ink">Are you coming?</h2>
        <p className={`stencil ${attendance ? "text-ok-deep" : "text-amber-deep"}`}>
          {attendance === "in"
            ? "You're in"
            : attendance === "probably"
              ? "Probably"
              : "Not answered yet"}
        </p>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Are you coming?</legend>
        <label className={pill}>
          <input
            type="radio"
            name="attendance"
            value="in"
            defaultChecked={attendance !== "probably"}
            disabled={blocked}
            className="accent-pine"
          />
          We&apos;re in
        </label>
        <label className={pill}>
          <input
            type="radio"
            name="attendance"
            value="probably"
            defaultChecked={attendance === "probably"}
            className="accent-pine"
          />
          Probably
        </label>
      </fieldset>
      {blocked && <p className="text-[13px] text-amber-deep">{DINNER_FULL_MESSAGE}</p>}
      <fieldset>
        <legend className="text-[13px] text-muted">Bringing anyone with you?</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          <label className="text-[13px] text-ink">
            Adults
            <input
              type="number"
              name="extra_adults"
              min={0}
              max={30}
              defaultValue={extraAdults}
              className={number}
            />
          </label>
          <label className="text-[13px] text-ink">
            Children
            <input
              type="number"
              name="extra_kids"
              min={0}
              max={30}
              defaultValue={extraKids}
              className={number}
            />
          </label>
        </div>
      </fieldset>
      <SubmitButton className="self-start min-h-11 rounded-full bg-pine px-5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep">
        Save my answer
      </SubmitButton>
    </form>
  );
}
