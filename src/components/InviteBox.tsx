import Link from "next/link";
import { InviteLink } from "@/components/InviteLink";
import { SectionHeader } from "@/components/SectionHeader";

export type InviteBoxStage = "full" | "compact" | "detail" | "folded";

/**
 * Which shape the trip-header invite widget takes. Only meaningful once
 * there's more than one packer to invite — a solo trip has nobody else on
 * the join clock, so callers should pass `isGroupTrip` straight through
 * rather than pre-filtering.
 *
 * Three group-trip stages, captain-confirmed on real joins (never on
 * "link copied" or anything else transient):
 *  - "full": nobody besides the creator has joined yet — the loud
 *    "Invite the others" pitch, unchanged from before this staging existed.
 *  - "compact": at least one other packer has joined, but not most of
 *    them — a single quiet row instead of the full explanation.
 *  - "folded": more than half the packers have joined — the widget steps
 *    out of the shared header entirely and the caller should render
 *    `InviteBoxDetails` on the People tab instead, matching where the
 *    Reset links already lived pre-header-consolidation.
 * A trip that's ended never shows the loud pitch (inviting to a trip
 * that's over doesn't read as a live ask) but keeps the full detail row
 * — link, code, Reset — reachable exactly as it did before this staging,
 * unless most people had already joined, in which case folding into
 * People still declutters every other tab.
 */
export function inviteBoxStage(
  unjoinedCount: number,
  packerCount: number,
  isGroupTrip: boolean,
  ended: boolean,
): InviteBoxStage {
  if (!isGroupTrip) return "detail";
  const joinedCount = packerCount - unjoinedCount;
  if (packerCount > 0 && joinedCount * 2 > packerCount) return "folded";
  if (ended) return "detail";
  if (joinedCount <= 1) return "full";
  return "compact";
}

type InviteBoxProps = {
  tripId: string;
  tripName: string;
  noun: string;
  shareToken: string;
  shareText: string;
  inviteCode: string | null;
  codeAddress: string;
  unjoinedCount: number;
  packerCount: number;
  unlinkedCount: number;
  isOwner: boolean;
  ended: boolean;
  isGroupTrip: boolean;
};

/**
 * The trip-level "invite the others" widget — link, sayable code, and
 * owner-only Reset links. Lives once in `(tabs)/layout.tsx`'s header, above
 * the tab bar, so it renders identically on every tab instead of being
 * duplicated inside two of them with drifting presentation.
 *
 * Its shape follows `inviteBoxStage` — loud while nobody but the creator has
 * joined, a quiet one-line row once someone else has, and gone from the
 * header entirely (see `InviteBoxDetails`, rendered on People instead) once
 * most of the group has. That staging is what keeps a trip everyone's
 * already on from repeating the same explanatory panel on every tab, first
 * mobile viewport included.
 */
export function InviteBox({
  tripId,
  tripName,
  noun,
  shareToken,
  shareText,
  inviteCode,
  codeAddress,
  unjoinedCount,
  packerCount,
  unlinkedCount,
  isOwner,
  ended,
  isGroupTrip,
}: InviteBoxProps) {
  const stage = inviteBoxStage(unjoinedCount, packerCount, isGroupTrip, ended);

  if (stage === "folded") return null;

  if (stage === "full") {
    return (
      <section className="mt-5 border-t border-hairline-strong pt-4">
        {/* Loud is carried by the caption's pine and by being the only
            thing under the title — not by a fill. The join count moves onto
            the caption rule, where a status belongs, which also buys back a
            line of the first screen. */}
        <SectionHeader
          title="Invite the others"
          tone="pine"
          trailing={
            <span className="text-[12px] text-faint">
              {unjoinedCount} of {packerCount} still to join
            </span>
          }
        />
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
          Anyone with this link can see the {noun} and join
          {unlinkedCount > 0 ? " — they just tap their own name" : ""}. No
          account needed until they do, and once they&apos;re in they can add
          to the list too, same as you.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <InviteLink
            path={`/join/${shareToken}`}
            codeClassName="min-w-0 flex-1 truncate rounded-lg border border-hairline-strong bg-surface px-3 py-2 font-mono text-[12px]"
            shareTitle={tripName}
            shareText={shareText}
          />
        </div>
        {/* The same invite, said rather than sent — for the half of
            inviting that happens out loud, across a kitchen or down the
            phone, where a 40-character link is no use at all. No button
            here: the code is meant to be read aloud, not copied. Kept to one
            short line at normal widths — the longer "Or say X — tell them to
            join at Y" phrasing wrapped. */}
        {inviteCode && (
          <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[12.5px] text-muted">
            <span className="stencil shrink-0 text-faint">Or use code</span>
            <code className="font-mono text-[14px] font-semibold tracking-[0.18em] text-ink">
              {inviteCode}
            </code>
            <span>
              at <span className="font-medium text-ink">{codeAddress}</span>.
            </span>
          </p>
        )}
        {isOwner && (
          <ResetLinks tripId={tripId} inviteCode={inviteCode} tone="loud" />
        )}
      </section>
    );
  }

  if (stage === "compact") {
    return (
      <section className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-hairline pt-2.5 text-[12.5px]">
        <span className="shrink-0 text-muted">
          {unjoinedCount} of {packerCount} still to join
        </span>
        <span className="shrink-0 text-faint" aria-hidden="true">
          ·
        </span>
        <InviteLink
          path={`/join/${shareToken}`}
          noun="invite"
          codeClassName="min-w-0 flex-1 truncate font-mono text-[11px] text-faint"
          shareTitle={tripName}
          shareText={shareText}
          shareButtonClassName="inline-flex shrink-0 items-center justify-center text-faint transition-colors hover:text-pine"
        />
        {isOwner && <ResetLinks tripId={tripId} inviteCode={inviteCode} tone="quiet" />}
      </section>
    );
  }

  return (
    <InviteBoxDetails
      tripId={tripId}
      tripName={tripName}
      noun={noun}
      shareToken={shareToken}
      shareText={shareText}
      inviteCode={inviteCode}
      codeAddress={codeAddress}
      unlinkedCount={unlinkedCount}
      isOwner={isOwner}
    />
  );
}

/**
 * The full link + sayable code + Reset row, with no "invite the others"
 * framing — the shape a trip settles into once most of the group has
 * already joined. Shared by `InviteBox`'s own "detail" stage (solo trips,
 * and ended trips below the fold threshold) and, once `inviteBoxStage`
 * returns "folded", the People tab — the one place the widget still lives
 * once it's stepped out of the shared header on every other tab.
 *
 * Carries the same "what does this link grant" disclosure as the loud
 * "full" stage above (F-03, `data/wpt-ux-audit-main-chain`) — this is the
 * quieter render a fresh organizer is actually more likely to land on
 * first, so it can't be the one place that says nothing.
 */
export function InviteBoxDetails({
  tripId,
  tripName,
  noun,
  shareToken,
  shareText,
  inviteCode,
  codeAddress,
  unlinkedCount = 0,
  isOwner,
}: {
  tripId: string;
  tripName: string;
  noun: string;
  shareToken: string;
  shareText: string;
  inviteCode: string | null;
  codeAddress: string;
  unlinkedCount?: number;
  isOwner: boolean;
}) {
  return (
    <section className="mt-4 flex flex-col gap-1.5 border-t border-hairline pt-2.5">
      <p className="text-[12px] leading-relaxed text-faint">
        Anyone with this link can see the {noun} and join
        {unlinkedCount > 0 ? " — they just tap their own name" : ""}. No
        account needed until they do, and once they&apos;re in they can add
        to the list too, same as you.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="stencil shrink-0 text-faint">Invite link</span>
        <InviteLink
          path={`/join/${shareToken}`}
          codeClassName="min-w-0 flex-1 truncate font-mono text-[12px]"
          shareTitle={tripName}
          shareText={shareText}
          shareButtonClassName="inline-flex shrink-0 items-center justify-center text-faint transition-colors hover:text-pine"
        />
        {isOwner && (
          <Link
            href={`/trips/${tripId}/people?confirm=reset-link`}
            aria-label="Reset the invite link"
            className="stencil shrink-0 text-faint transition-colors hover:text-pine"
          >
            Reset
          </Link>
        )}
      </div>
      {inviteCode && (
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[12px] text-faint">
          <span className="stencil shrink-0">Or use code</span>
          <code className="font-mono text-[13px] font-semibold tracking-[0.18em] text-muted">
            {inviteCode}
          </code>
          <span>
            at <span className="font-medium">{codeAddress}</span>
          </span>
          {isOwner && (
            <>
              {/* Without the separator this reads as one string —
                  "at localhost:3210/join RESET" — same ink, same size, no
                  punctuation between an address and a control. The `·` is
                  the divider idiom the rest of the app already uses. */}
              <span aria-hidden="true">·</span>
              <Link
                href={`/trips/${tripId}/people?confirm=reset-code`}
                aria-label="Reset the invite code"
                className="stencil shrink-0 transition-colors hover:text-pine"
              >
                Reset
              </Link>
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** Owner-only Reset links, styled for either the loud full card or the
    quiet compact row — both deep-link to People, same as `InviteBoxDetails`,
    since layouts don't get `searchParams` in this app. */
function ResetLinks({
  tripId,
  inviteCode,
  tone,
}: {
  tripId: string;
  inviteCode: string | null;
  tone: "loud" | "quiet";
}) {
  const returnTo = `/trips/${tripId}/people`;
  if (tone === "loud") {
    return (
      <p className="mt-3 text-[12.5px] text-faint">
        Ended up somewhere it shouldn&apos;t?{" "}
        <Link
          href={`${returnTo}?confirm=reset-link`}
          className="text-muted underline underline-offset-2 transition-colors hover:text-pine"
        >
          Reset the link
        </Link>
        {inviteCode && (
          <>
            {" · "}
            <Link
              href={`${returnTo}?confirm=reset-code`}
              className="text-muted underline underline-offset-2 transition-colors hover:text-pine"
            >
              Reset the code
            </Link>
          </>
        )}
        {" — "}whichever you reset, the other keeps working.
      </p>
    );
  }
  return (
    <Link
      href={`${returnTo}?confirm=reset-link`}
      aria-label="Reset the invite link"
      className="stencil shrink-0 text-faint transition-colors hover:text-pine"
    >
      Reset
    </Link>
  );
}
