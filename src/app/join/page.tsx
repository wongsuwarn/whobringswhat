import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  previewTripByCode,
  resolveInviteCode,
  type InviteCodeResolution,
} from "@/lib/data/trips";
import { getMyProfile } from "@/lib/data/account";
import { normalizeInviteCode } from "@/lib/invite-code";
import { readJoinFlash } from "@/lib/join-flash";
import {
  joinTargetSuffix,
  parseJoinTarget,
  targetTripPath,
} from "@/lib/join-target";
import { JoinCard } from "@/components/JoinCard";
import { JoinCodeCard } from "@/components/JoinCodeCard";
import { JoinIdentity } from "@/components/JoinIdentity";
import { JoinShell } from "@/components/JoinShell";
import { joinTripByCodeAction } from "./actions";

/**
 * Static, and deliberately so. The token page builds its metadata from the
 * trip, because unfurling a pasted link in a group chat is most of that
 * page's job. A code is said out loud, never unfurled — and resolving one
 * costs an attempt against a per-account rate limit, so generating metadata
 * the same way would silently burn two attempts per page load and halve
 * everyone's budget from ten to five.
 */
export const metadata: Metadata = {
  title: "Join with a code — Who Brings What",
  robots: { index: false },
};

/**
 * The short way in. Someone reads you five characters across a kitchen —
 * "AB321" — and this is where you type them.
 *
 * Two steps, and the split is a privacy decision, not a flow preference. A
 * five-character code is guessable in a way an invite link isn't, so anyone
 * holding one sees a name and some dates and nothing about anybody; the real
 * card (who's coming, what's still needed) waits until they've signed in,
 * which is what makes the per-account rate limit possible. Past that point
 * this is the link flow exactly: the same JoinCard, the same "which one are
 * you?", the same shared join body in SQL.
 */
export default async function JoinByCodePage({
  searchParams,
}: {
  searchParams: Promise<{
    code?: string;
    error?: string;
    f?: string;
    item?: string;
    list?: string;
    ask?: string;
  }>;
}) {
  const { code: rawCode, error, f, item, list, ask } = await searchParams;
  const code = normalizeInviteCode(rawCode);
  const target = parseJoinTarget({ item, list, ask });
  // The code lives in the URL, like the token does in its own page — so this
  // screen is refresh-safe, bookmarkable, and shareable as a link by anyone
  // who'd rather paste than say it.
  const nextPath = `/join?code=${encodeURIComponent(code)}${joinTargetSuffix(target)}`;
  const targetFields = {
    ...(item ? { item } : {}),
    ...(list ? { list } : {}),
    ...(ask ? { ask } : {}),
  };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!code) {
    return (
      <JoinShell>
        <CodeEntry targetFields={targetFields} />
      </JoinShell>
    );
  }

  // ---------------------------------------------------------------------
  // Signed out: the minimal preview. preview_by_invite_code is granted to
  // anon and returns a name and dates — no members, no lists, nothing that
  // would reward guessing.
  // ---------------------------------------------------------------------
  if (!user) {
    const preview = await previewTripByCode(supabase, code);
    if (!preview) {
      return (
        <JoinShell>
          <NoSuchCode code={code} targetFields={targetFields} />
        </JoinShell>
      );
    }
    return (
      <JoinShell>
        <JoinCodeCard preview={preview} code={code} nextPath={nextPath} />
      </JoinShell>
    );
  }

  // ---------------------------------------------------------------------
  // Signed in: the real thing, behind the rate limiter.
  // ---------------------------------------------------------------------
  // Sent back here by a failed join? Its redirect carries `f`, the id of the
  // note (join-flash.ts) that submit left: the outcome of the resolve the
  // action already made for this code, and/or the typed name. With an
  // outcome, show it as is: resolving again would count a second attempt for
  // the same submit. A visit without `f` never reads a note.
  const flash =
    f !== undefined ? await readJoinFlash(f, { code, userId: user.id }) : null;

  // An outcome redirect (it has `f` and no `error`) whose note is gone:
  // lapsed, or the browser dropped it. That submit already made its one
  // counted resolve, so don't make another on its behalf; offer a fresh look
  // instead, which the visitor chooses to spend.
  if (f !== undefined && error === undefined && !flash?.outcome) {
    return (
      <JoinShell>
        <CheckAgain nextPath={nextPath} />
      </JoinShell>
    );
  }

  const resolution: InviteCodeResolution =
    flash?.outcome === "throttled"
      ? { status: "throttled" }
      : flash?.outcome === "not_found"
        ? { status: "not_found" }
        : await resolveInviteCode(supabase, code);

  if (resolution.status === "throttled") {
    return (
      <JoinShell>
        <Throttled />
      </JoinShell>
    );
  }

  if (resolution.status === "not_found") {
    return (
      <JoinShell>
        <NoSuchCode code={code} targetFields={targetFields} throttled />
      </JoinShell>
    );
  }

  // Already on this trip? Straight through — to the specific item or ask a
  // digest link pointed at, if any, not just the bare trip page.
  if (resolution.already_member) {
    redirect(targetTripPath(resolution.trip_id, target));
  }

  if (!resolution.preview) {
    return (
      <JoinShell>
        <h1 className="font-display text-statement font-semibold text-ink">
          We couldn&apos;t open {resolution.name}
        </h1>
        <p className="mt-3 text-read text-faint">
          The code is right — something went wrong loading the rest. Try again
          in a moment.
        </p>
      </JoinShell>
    );
  }

  const typedName = flash?.name || null;
  const preferredName =
    typedName ?? (await getMyProfile(supabase))?.preferred_name ?? null;

  return (
    <JoinShell>
      <JoinCard
        preview={resolution.preview}
        nextPath={nextPath}
        error={error}
        showSignIn={false}
      />
      <JoinIdentity
        members={resolution.preview.members}
        preferredName={preferredName}
        action={joinTripByCodeAction}
        hidden={{ code, ...targetFields }}
      />
    </JoinShell>
  );
}

/**
 * Back from a join whose result we no longer have. Deliberately makes no
 * lookup of its own: the link is a plain visit, so checking the code again
 * is the visitor's choice, like typing it in was. Never prefetched, so the
 * lookup it leads to only happens on a real tap.
 */
function CheckAgain({ nextPath }: { nextPath: string }) {
  return (
    <>
      <h1 className="font-display text-statement font-semibold text-ink">
        That didn&apos;t go through
      </h1>
      <p className="mt-3 text-read leading-relaxed text-faint">
        We lost track of what happened with that last try. Take another look
        at the code and you can join from there.
      </p>
      <Link
        href={nextPath}
        prefetch={false}
        className="mt-5 inline-block rounded-full bg-pine px-5 py-2.5 text-[14.5px] font-semibold text-white transition-colors hover:bg-pine-deep"
      >
        Check the code again
      </Link>
    </>
  );
}

function Throttled() {
  return (
    <>
      <h1 className="font-display text-statement font-semibold text-ink">
        That&apos;s a lot of tries
      </h1>
      {/* No duration named on purpose: the window is fifteen minutes
          normally but an hour once an account has failed enough times
          overall (invite_code_attempt_gate, 0074), and the RPC returns a
          bare "throttled" — so any specific number would be a promise this
          page can't check. */}
      <p className="mt-3 text-read leading-relaxed text-faint">
        We&apos;ve stopped checking codes on this account for a bit — it&apos;s
        how we keep people from guessing their way into other people&apos;s
        trips. Come back and try again in a little while, or ask whoever
        invited you to send the link instead, which never has this limit.
      </p>
      <p className="mt-4 text-aside text-faint">
        Nothing&apos;s wrong with your account, and nothing needs fixing.
      </p>
    </>
  );
}

/**
 * A plain GET form, so the code ends up in the URL exactly as if someone had
 * been sent `/join?code=AB321` — one screen, one address, no client state,
 * and it works with JavaScript off like everything else here.
 */
function CodeForm({
  targetFields,
  defaultValue,
  className = "",
}: {
  targetFields: Record<string, string>;
  defaultValue?: string;
  className?: string;
}) {
  return (
    <form method="get" className={`flex gap-2 ${className}`}>
      {Object.entries(targetFields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <input
        name="code"
        required
        defaultValue={defaultValue}
        maxLength={12}
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Invite code"
        placeholder="AB321"
        className="min-w-0 flex-1 border border-rule-strong bg-surface px-3.5 py-2.5 font-mono text-[17px] font-semibold uppercase tracking-[0.18em] text-ink placeholder:font-normal placeholder:tracking-normal placeholder:text-faint focus:border-pine focus:outline-none"
      />
      <button
        type="submit"
        className="shrink-0 rounded-full bg-pine px-5 py-2.5 text-[14.5px] font-semibold text-white transition-colors hover:bg-pine-deep"
      >
        Go
      </button>
    </form>
  );
}

function CodeEntry({ targetFields }: { targetFields: Record<string, string> }) {
  return (
    <>
      <h1 className="font-display text-statement font-semibold leading-tight text-ink">
        Got a code?
      </h1>
      <p className="mt-3 text-read leading-relaxed text-faint">
        Whoever&apos;s organising can read you a short code — two letters and
        three numbers. Type it in and you&apos;re at the right place.
      </p>
      <CodeForm targetFields={targetFields} className="mt-5" />
      <p className="mt-3 text-aside leading-snug text-faint">
        Sent a link instead? Just tap it — it does the same thing.
      </p>
    </>
  );
}

/**
 * Wrong code. The form comes back with what was typed still in it, because
 * the likeliest cause by far is one mis-heard character — and the copy stays
 * away from "try again" for a signed-in visitor, where every attempt is
 * counted and a determined re-typer could lock themselves out holding a
 * perfectly good code.
 */
function NoSuchCode({
  code,
  targetFields,
  throttled = false,
}: {
  code: string;
  targetFields: Record<string, string>;
  /** True once attempts are being counted — i.e. the viewer is signed in. */
  throttled?: boolean;
}) {
  return (
    <>
      <h1 className="font-display text-statement font-semibold leading-tight text-ink">
        Nothing matches {code}
      </h1>
      <p className="mt-3 text-read leading-relaxed text-faint">
        Worth checking the characters against whoever read them out — B and 8,
        S and 5, G and 6 are the ones that go wrong.
        {throttled
          ? " We only allow so many tries in a row, so it's worth checking rather than keeping going."
          : ""}
      </p>
      <CodeForm targetFields={targetFields} defaultValue={code} className="mt-5" />
      <p className="mt-4 border-t border-hairline-strong pt-4 text-aside text-faint">
        Or ask them for the invite link instead — it opens the same{" "}
        <Link
          href="/"
          className="text-faint underline underline-offset-2 hover:text-pine"
        >
          shared packing list
        </Link>
        , no code needed.
      </p>
    </>
  );
}
