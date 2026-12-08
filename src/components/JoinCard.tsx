import type { TripPreview } from "@/lib/data/trips";
import { formatTimeOfDay, formatTripDates } from "@/lib/dates";
import { vocab } from "@/lib/vocab";
import { Avatar } from "@/components/Avatar";
import { JoinSignIn } from "@/components/JoinSignIn";

/**
 * The trip-preview card shown at the join flow's entry point — title, dates,
 * member chips, "what's needed" list, and (signed out) the sign-in options.
 * Shared so a second entry point (a short human-typeable code) can render the
 * identical card without duplicating or drifting from this one.
 */
export function JoinCard({
  preview,
  nextPath,
  error,
  showSignIn = true,
  preselectName,
  isDinner = false,
}: {
  preview: TripPreview;
  /** Unencoded deep-link target to return to after sign-in, e.g. `/join/<token>?item=<id>`. */
  nextPath: string;
  error?: string;
  /** False once the viewer is already signed in — the caller renders its own next step instead. */
  showSignIn?: boolean;
  /**
   * A per-member invite link (0097/0099) already knows who this is for —
   * said up front, before auth, since this card renders pre-sign-in too and
   * the pre-match should be visible at the very first screen.
   */
  preselectName?: string | null;
  /** A shared meal: the card leads with the reply, not the sign-in. */
  isDinner?: boolean;
}) {
  const dates = formatTripDates(
    preview.start_date,
    preview.end_date,
    preview.date_precision,
  );
  const v = vocab(preview.kind);

  return (
    <>
      <p className="text-center text-read text-faint">
        {isDinner ? (
          <>
            A shared meal. Say if you&apos;re coming, and see what&apos;s
            still to bring.
          </>
        ) : (
          <>
            A shared plan for the people going. See what&apos;s needed and say
            what you&apos;re {v.packVerb}ing — or just let them know you&apos;re
            coming.
          </>
        )}
      </p>
      <p className="stencil mt-5 text-pine">
        {preselectName
          ? `You're invited to join as ${preselectName}`
          : isDinner
            ? "You're invited to dinner"
            : "You're invited"}
      </p>
      <h1 className="mt-1 font-display text-statement font-semibold text-ink">
        {preview.name}
      </h1>
      <p className="mt-2 text-read text-faint">
        {[
          dates,
          formatTimeOfDay(preview.start_time),
          `${preview.members.length} ${isDinner ? "coming" : "going"}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>

      {preview.members.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {preview.members.map((m) => (
            <span
              key={m.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-surface py-1 pl-1 pr-2.5 text-[12.5px] text-faint"
            >
              <Avatar
                memberId={m.id}
                name={m.display_name}
                size="sm"
                color={m.avatar_color}
              />
              {m.display_name}
            </span>
          ))}
        </div>
      )}

      {error && (
        <p className="mt-5 border-y border-amber-line bg-amber-soft px-4 py-3 text-read text-amber-deep">
          {error}
        </p>
      )}

      {showSignIn && <JoinSignIn nextPath={nextPath} />}
    </>
  );
}
