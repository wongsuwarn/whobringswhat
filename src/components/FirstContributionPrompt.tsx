"use client";

import Link from "next/link";
import { useTripStore } from "@/components/TripStoreProvider";
import { memberHasCommitment } from "@/lib/activation";

/**
 * One compact first-run movement. It is server-rendered and the link works
 * without JavaScript; once hydrated, the live trip store makes it disappear
 * in the same interaction as the member's first commitment.
 */
export function FirstContributionPrompt({
  currentMemberId,
  gapsHref,
  showingGaps,
}: {
  currentMemberId: string;
  gapsHref: string;
  showingGaps: boolean;
}) {
  const store = useTripStore();
  if (memberHasCommitment(store.lists, currentMemberId)) return null;

  return (
    <section className="border-t border-hairline-strong pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
        <p className="text-[13.5px] text-muted">
          <span className="stencil mr-2 text-pine">You&apos;re in</span>
          Pick one thing below and say you&apos;ll bring it.
        </p>
        {!showingGaps && (
          <Link
            href={gapsHref}
            className="shrink-0 text-[13px] font-semibold text-pine underline underline-offset-2 hover:text-pine-deep"
          >
            Show me what&apos;s needed
          </Link>
        )}
      </div>
      <details className="mt-1.5 text-[12.5px] text-faint">
        <summary className="inline cursor-pointer transition-colors hover:text-ink">
          How coverage works
        </summary>
        <p className="mt-1.5 max-w-xl leading-relaxed">
          A commitment closes a gap. A spare stays an offer until someone
          takes it up. Only you can see whether your own things are packed.
        </p>
      </details>
    </section>
  );
}
