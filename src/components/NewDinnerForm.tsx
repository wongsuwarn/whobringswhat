import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";

export function NewDinnerForm({
  error,
  action,
  defaultDisplayName,
  defaults,
}: {
  error?: string;
  action: (formData: FormData) => void | Promise<void>;
  defaultDisplayName: string;
  defaults: {
    idea?: string;
    venue?: string;
    start_date?: string;
    start_time?: string;
    max_headcount?: string;
    venue_notes?: string;
    oven_count?: string;
    display_name?: string;
  };
}) {
  const field =
    "mt-1 w-full rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-ink placeholder:text-faint focus:border-pine focus:outline-none";

  return (
    <form action={action} className="flex flex-col gap-4">
      <div>
        <Link href="/" className="stencil text-faint hover:text-ink">
          ← Home
        </Link>
        <h1 className="mt-3 font-display text-[28px] font-semibold leading-tight text-ink">
          Plan a dinner
        </h1>
        <p className="mt-1 text-[14px] text-muted">
          An idea and a place are enough to share. The date can wait.
        </p>
      </div>
      {error && (
        <p className="text-[13.5px] text-danger" role="alert">
          {error}
        </p>
      )}
      <label className="text-[13px] font-medium text-ink">
        What&apos;s the idea?
        <input
          name="idea"
          required
          defaultValue={defaults.idea}
          placeholder="Friendsgiving at ours, bring something"
          className={field}
        />
      </label>
      <label className="text-[13px] font-medium text-ink">
        Where?
        <input
          name="venue"
          required
          defaultValue={defaults.venue}
          placeholder="Maya's flat"
          className={field}
        />
      </label>
      <label className="text-[13px] font-medium text-ink">
        Your name
        <input
          name="display_name"
          defaultValue={defaults.display_name || defaultDisplayName}
          placeholder="What should we call you?"
          className={field}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-[13px] font-medium text-ink">
          Date
          <input
            type="date"
            name="start_date"
            defaultValue={defaults.start_date}
            className={field}
          />
          <span className="mt-1 block text-[12px] font-normal text-faint">
            Leave blank if the date is still to be decided.
          </span>
        </label>
        <label className="text-[13px] font-medium text-ink">
          Time
          <input
            type="time"
            name="start_time"
            defaultValue={defaults.start_time}
            className={field}
          />
        </label>
      </div>
      <label className="text-[13px] font-medium text-ink">
        Max headcount
        <input
          type="number"
          name="max_headcount"
          min={1}
          defaultValue={defaults.max_headcount}
          placeholder="No cap"
          className={field}
        />
      </label>
      <label className="text-[13px] font-medium text-ink">
        Venue notes
        <textarea
          name="venue_notes"
          rows={3}
          defaultValue={defaults.venue_notes}
          placeholder="One oven, four-ring hob, small fridge"
          className={field}
        />
      </label>
      <label className="text-[13px] font-medium text-ink">
        Ovens
        <input
          type="number"
          name="oven_count"
          min={0}
          defaultValue={defaults.oven_count || "2"}
          className={field}
        />
      </label>
      <SubmitButton className="mt-1 self-start rounded-full bg-pine px-5 py-2.5 text-[14px] font-semibold text-white hover:bg-pine-deep">
        Share the dinner
      </SubmitButton>
    </form>
  );
}
