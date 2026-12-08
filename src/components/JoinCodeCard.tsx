import type { InviteCodePreview } from "@/lib/data/trips";
import { formatTripDates } from "@/lib/dates";
import { JoinSignIn } from "@/components/JoinSignIn";

/**
 * What a code alone buys you: a name, some dates, and a way in. Nothing about
 * anyone.
 *
 * This is deliberately NOT JoinCard. A five-character code is guessable in a
 * way a share token isn't, so the roster and the lists wait behind signing in
 * — which is also what makes rate-limiting possible at all, since every RPC
 * here runs server-side and Postgres would otherwise see one egress IP for
 * every visitor combined. The card is small on purpose, and the small print
 * says so rather than leaving it to look like a page that failed to load.
 */
export function JoinCodeCard({
  preview,
  code,
  nextPath,
}: {
  preview: InviteCodePreview;
  /** Shown back so someone can check they typed what they heard. */
  code: string;
  nextPath: string;
}) {
  const dates = formatTripDates(
    preview.start_date,
    preview.end_date,
    preview.date_precision,
  );

  return (
    <>
      <p className="text-center text-read text-faint">
        A shared packing list for the people going. Everyone can see what&apos;s
        needed, and say what they&apos;re bringing.
      </p>
      <p className="stencil mt-5 text-pine">You&apos;re invited</p>
      <h1 className="mt-1 font-display text-statement font-semibold text-ink">
        {preview.name}
      </h1>
      {dates && <p className="mt-2 text-read text-faint">{dates}</p>}

      <p className="mt-4 flex flex-wrap items-center gap-2 text-aside text-faint">
        <span className="stencil">Code</span>
        <code className="border border-hairline-strong bg-surface px-2.5 py-1 font-mono text-[13px] font-semibold tracking-[0.18em] text-faint">
          {code}
        </code>
      </p>

      <JoinSignIn nextPath={nextPath} />

      <p className="mt-4 border-t border-hairline-strong pt-4 text-aside leading-snug text-faint">
        Who&apos;s coming and what&apos;s still needed stay behind the sign-in —
        a short code is easy to say out loud, which also makes it easy to
        guess, so it only ever opens the door this far.
      </p>
    </>
  );
}
