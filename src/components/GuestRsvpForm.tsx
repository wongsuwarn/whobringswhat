import { SubmitButton } from "@/components/SubmitButton";
import { DINNER_FULL_MESSAGE } from "@/lib/dinner";
import { guestRsvpAction } from "@/app/join/[token]/guest-actions";

export function GuestRsvpForm({
  token,
  full,
  error,
}: {
  token: string;
  full: boolean;
  error?: string;
}) {
  const field =
    "mt-1 block w-full rounded-lg border border-field bg-surface px-3 py-2.5 text-[16px] text-ink focus:border-pine focus:outline-none";
  const number =
    "mt-1 block w-20 rounded-lg border border-field bg-surface px-2 py-2.5 text-[16px] tabular-nums text-ink focus:border-pine focus:outline-none";
  const pill =
    "flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border border-field bg-surface px-4 text-[15px] text-ink transition-colors has-checked:border-pine has-checked:bg-pine-soft has-checked:font-medium has-disabled:cursor-not-allowed has-disabled:opacity-60 sm:flex-none";

  return (
    <form
      action={guestRsvpAction}
      className="mt-6 flex flex-col gap-4 border border-hairline-strong bg-surface px-4 pb-5 pt-3 sm:px-5"
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-hairline pb-2">
        <h2 className="font-display text-[20px] font-medium text-ink">Are you coming?</h2>
        <p className="stencil text-pine">No account needed</p>
      </div>
      {error && (
        <p className="border-y border-amber-line bg-amber-soft px-3 py-2 text-[14px] text-amber-deep">
          {error}
        </p>
      )}
      {full && <p className="text-[14px] text-amber-deep">{DINNER_FULL_MESSAGE}</p>}
      <input type="hidden" name="token" value={token} />
      <label className="text-[14px] text-muted">
        Your name
        <input name="name" required maxLength={80} autoComplete="given-name" className={field} />
      </label>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Are you coming?</legend>
        <label className={pill}>
          <input
            type="radio"
            name="attendance"
            value="in"
            defaultChecked={!full}
            disabled={full}
            className="accent-pine"
          />
          We&apos;re in
        </label>
        <label className={pill}>
          <input
            type="radio"
            name="attendance"
            value="probably"
            defaultChecked={full}
            className="accent-pine"
          />
          Probably
        </label>
      </fieldset>
      <fieldset>
        <legend className="text-[14px] text-muted">Bringing anyone with you?</legend>
        <div className="mt-1 flex flex-wrap gap-4">
          <label className="text-[14px] text-ink">
            Adults
            <input name="extra_adults" type="number" min={0} max={30} defaultValue={0} className={number} />
          </label>
          <label className="text-[14px] text-ink">
            Children
            <input name="extra_kids" type="number" min={0} max={30} defaultValue={0} className={number} />
          </label>
        </div>
      </fieldset>
      <label className="text-[14px] text-muted">
        Anything you can&apos;t eat? One per line.
        <textarea name="needs" rows={3} className={field} placeholder="e.g. vegetarian, no nuts" />
        <span className="mt-1 block text-[13px] text-faint">
          Shared with this dinner, so whoever cooks can plan around it.
        </span>
      </label>
      <SubmitButton className="min-h-12 w-full rounded-full bg-pine px-6 text-[16px] font-semibold text-white transition-colors hover:bg-pine-deep sm:w-auto sm:self-start">
        Save my answer
      </SubmitButton>
    </form>
  );
}
