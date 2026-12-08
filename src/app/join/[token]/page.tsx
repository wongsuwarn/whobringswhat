import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  dinnerPublicFacts,
  getUserTrips,
  previewTripByToken,
  resolveGuestSecret,
  resolveMemberInviteToken,
} from "@/lib/data/trips";
import { readGuestSecret } from "@/lib/guest-cookie";
import { SubmitButton } from "@/components/SubmitButton";
import { getMyProfile } from "@/lib/data/account";
import { formatTimeOfDay, formatTripDates } from "@/lib/dates";
import { vocab } from "@/lib/vocab";
import { isUuid } from "@/lib/ids";
import { joinTargetQuery, parseJoinTarget, targetTripPath } from "@/lib/join-target";
import { joinActivationSections } from "@/lib/join-preview";
import { GuestRsvpForm } from "@/components/GuestRsvpForm";
import { JoinCard } from "@/components/JoinCard";
import { JoinIdentity } from "@/components/JoinIdentity";
import { JoinListPreview } from "@/components/JoinListPreview";
import { JoinSignIn } from "@/components/JoinSignIn";
import { JoinShell as Shell } from "@/components/JoinShell";
import {
  dismissGuestRsvpAction,
  joinTripAction,
  joinTripViaMemberTokenAction,
  linkGuestRsvpAction,
} from "./actions";

function GuestAccountLink({
  name,
  token,
  replacing,
}: {
  name: string;
  token: string;
  replacing: boolean;
}) {
  return (
    <form className="mt-8">
      <p className="text-pretty text-[15px] text-ink">
        You RSVP&apos;d on this device as {name}. Link it to your account?
      </p>
      {replacing ? (
        <p className="mt-2 text-[14px] text-faint">
          This replaces your RSVP and needs on this dinner with that reply.
        </p>
      ) : null}
      <input type="hidden" name="token" value={token} />
      <div className="mt-4 flex flex-wrap gap-3">
        <SubmitButton
          formAction={linkGuestRsvpAction}
          className="min-h-11 rounded-full bg-pine px-5 py-2 text-[14px] font-semibold text-white"
        >
          Link
        </SubmitButton>
        <SubmitButton
          formAction={dismissGuestRsvpAction}
          className="min-h-11 rounded-lg border border-hairline bg-surface px-5 py-2 text-[14px] font-semibold text-ink"
        >
          Not me
        </SubmitButton>
      </div>
    </form>
  );
}

/**
 * What a group chat unfurls when the link is pasted in. The trip-specific OG
 * *image* already lives in opengraph-image.tsx; without this the title and
 * description fell back to the generic site ones, so WhatsApp showed a good
 * picture under a vague "Who Brings What". Now the whole preview names the
 * trip and says what tapping through gets you. `noindex` because a join token
 * is a capability URL (robots.ts disallows /join/ too) — the unfurl still
 * works, crawlers read OG tags regardless.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  if (!isUuid(token)) {
    return { title: "Invite link — Who Brings What", robots: { index: false } };
  }
  const supabase = await createClient();
  let preview: Awaited<ReturnType<typeof previewTripByToken>> = null;
  try {
    preview = await previewTripByToken(supabase, token);
    // A share link didn't match — try the per-member door (0097/0099).
    // resolve_member_invite_token is anon-granted with no rate limit, same
    // as preview_trip_by_token, so this costs nothing extra to try.
    if (!preview) {
      const memberResolution = await resolveMemberInviteToken(supabase, token);
      preview = memberResolution?.preview ?? null;
    }
  } catch {
    // A transient failure shouldn't blank the unfurl — fall through to generic.
  }

  if (!preview) {
    return { title: "Invite link — Who Brings What", robots: { index: false } };
  }

  const totalGaps = preview.lists.reduce((sum, l) => sum + l.gap_count, 0);
  const facts = [
    formatTripDates(preview.start_date, preview.end_date, preview.date_precision),
    formatTimeOfDay(preview.start_time),
    preview.members.length > 0 ? `${preview.members.length} going` : null,
    totalGaps > 0 ? `${totalGaps} still need${totalGaps === 1 ? "s" : ""} someone` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const v = vocab(preview.kind);
  const title = `You're invited to ${preview.name}`;
  const description = `${facts ? `${facts}. ` : ""}See who's coming and what everyone's ${v.packVerb}ing. Tap your name to join — no account needed to have a look.`;

  return {
    title,
    description,
    robots: { index: false },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * The other end of the share link. A member is a name before it's an account,
 * so joining is usually just "which one are you?" — tap your name, and
 * everything already assigned to it is yours. Signing in (or up) happens
 * only at the moment it's needed, with this page as the return address.
 */
export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string; item?: string; list?: string; ask?: string }>;
}) {
  const { token } = await params;
  const { error, item, list, ask } = await searchParams;
  const target = parseJoinTarget({ item, list, ask });
  if (!isUuid(token)) notFound();

  const supabase = await createClient();
  const preview = await previewTripByToken(supabase, token);

  // A share link didn't match — try the per-member door before giving up
  // (0097/0099). Its own resolver, not a widened preview_trip_by_token —
  // same one-narrow-function-per-anon-capability-token rule
  // preview_by_invite_code already established.
  const memberResolution = preview
    ? null
    : await resolveMemberInviteToken(supabase, token);

  const resolvedPreview = preview ?? memberResolution?.preview ?? null;

  if (!resolvedPreview) notFound();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const dinnerFacts = preview ? await dinnerPublicFacts(supabase, token) : null;
  const guestSecret = dinnerFacts ? await readGuestSecret() : null;
  let guestHere: Awaited<ReturnType<typeof resolveGuestSecret>> = null;
  if (guestSecret) {
    try {
      const resolved = await resolveGuestSecret(supabase, guestSecret);
      guestHere =
        resolved != null &&
        resolved.trip_id === dinnerFacts?.trip_id &&
        resolved.trip_id === resolvedPreview.id
          ? resolved
          : null;
    } catch {
      guestHere = null;
    }
  }

  // Already on this trip? Straight through — unless this device still has
  // a guest reply for this dinner, in which case linking is a choice.
  let preferredName: string | null = null;
  let alreadyMember = false;
  if (user) {
    const myTrips = await getUserTrips(supabase, user.id);
    alreadyMember = myTrips.some((t) => t.id === resolvedPreview.id);
    if (alreadyMember && !guestHere) {
      redirect(targetTripPath(resolvedPreview.id, target));
    }
    // The account-page "what should we call you?" prefills the name field —
    // a returning user shouldn't retype their own name on every invite.
    preferredName = (await getMyProfile(supabase))?.preferred_name ?? null;
  }

  if (user && alreadyMember && guestHere) {
    return (
      <Shell>
        <h1 className="font-display text-statement font-semibold text-ink">
          {resolvedPreview.name}
        </h1>
        {error ? <p className="mt-3 text-[14px] text-danger">{error}</p> : null}
        <GuestAccountLink name={guestHere.display_name} token={token} replacing />
      </Shell>
    );
  }

  // The one person this link was for already claimed it — a friendlier
  // state than letting the join RPC error out. Anyone still holding this
  // exact link (signed in or not) can ask for a fresh one instead.
  if (memberResolution?.alreadyJoined) {
    return (
      <Shell>
        <h1 className="font-display text-statement font-semibold text-ink">
          {memberResolution.preselectName} has already joined
        </h1>
        <p className="mt-3 text-read text-faint">
          Someone already joined {resolvedPreview.name} using this link. If
          that wasn&apos;t you, ask whoever&apos;s organising for a way in —
          the trip&apos;s invite link or code works for anyone.
        </p>
      </Shell>
    );
  }

  const nextPath = `/join/${token}${joinTargetQuery(target)}`;
  const action = memberResolution ? joinTripViaMemberTokenAction : joinTripAction;
  const dinnerFull =
    dinnerFacts?.max_headcount != null &&
    dinnerFacts.confirmed >= dinnerFacts.max_headcount;
  const signInHref = !user ? `/login?next=${encodeURIComponent(nextPath)}` : undefined;

  // A signed-out dinner guest replies first and signs in only to take a dish.
  if (dinnerFacts && !user) {
    return (
      <Shell>
        <JoinCard
          preview={resolvedPreview}
          nextPath={nextPath}
          error={guestHere ? error : undefined}
          showSignIn={false}
          preselectName={memberResolution?.preselectName}
          isDinner
        />
        {guestHere ? (
          <p className="mt-6 border border-hairline-strong bg-surface px-4 py-3 text-[15px] text-ink">
            You&apos;re down as {guestHere.display_name}.{" "}
            <a
              href={`/guest/${guestSecret}`}
              className="inline-flex min-h-11 items-center text-pine underline"
            >
              Edit or remove your answer
            </a>
          </p>
        ) : (
          <GuestRsvpForm token={token} full={dinnerFull} error={error} />
        )}
        <JoinListPreview preview={resolvedPreview} signInHref={signInHref} />
        <JoinSignIn
          nextPath={nextPath}
          lead="Bringing a dish? Sign in to say which — you'll come straight back here."
        />
      </Shell>
    );
  }

  return (
    <Shell>
      <JoinCard
        preview={resolvedPreview}
        nextPath={nextPath}
        error={error}
        showSignIn={!user}
        preselectName={memberResolution?.preselectName}
        isDinner={Boolean(dinnerFacts)}
      />

      {joinActivationSections(Boolean(user)).map((section) =>
        section === "identity" && user ? (
          // Guest RSVP rows are omitted by the preview RPCs before this list.
          <JoinIdentity
            key="identity"
            members={resolvedPreview.members}
            preferredName={preferredName}
            action={action}
            hidden={{
              token,
              ...(item ? { item } : {}),
              ...(list ? { list } : {}),
              ...(ask ? { ask } : {}),
            }}
            preselectMemberId={memberResolution?.preselectMemberId}
          />
        ) : (
          <JoinListPreview
            key="preview"
            preview={resolvedPreview}
            signInHref={dinnerFacts ? signInHref : undefined}
          />
        ),
      )}

      {user && guestHere ? (
        <GuestAccountLink
          name={guestHere.display_name}
          token={token}
          replacing={false}
        />
      ) : null}

    </Shell>
  );
}
