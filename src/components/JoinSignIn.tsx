import Link from "next/link";
import { GoogleSignInButton, OrDivider } from "@/components/GoogleSignInButton";

/**
 * "Sign in to join — you'll come straight back here", and the three ways to
 * do it. Shared by both front doors: the full JoinCard the share link opens,
 * and the minimal card a short invite code opens before anyone has proved
 * they should see more. Same words either way — the hesitation is the same
 * hesitation, and the answer to it shouldn't drift between two files.
 */
export function JoinSignIn({ nextPath, lead }: { nextPath: string; lead?: string }) {
  return (
    <div className="mt-7 flex flex-col gap-3">
      <p className="text-read text-faint">
        {lead ?? "Sign in to join — you'll come straight back here."}
      </p>
      <GoogleSignInButton next={nextPath} />
      <OrDivider />
      <div className="flex gap-2">
        <Link
          href={`/signup?next=${encodeURIComponent(nextPath)}`}
          className="flex-1 rounded-full bg-pine px-4 py-3 text-center text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
        >
          Join with email
        </Link>
      </div>
      <p className="text-center text-read text-faint">
        Already have an account?{" "}
        <Link
          href={`/login?next=${encodeURIComponent(nextPath)}`}
          className="font-semibold text-pine underline underline-offset-2"
        >
          Log in
        </Link>
      </p>
      {/* Most people arrive here on a friend's say-so, not their own
          research — answer the "what am I signing up for?" flinch at the
          moment it happens. */}
      <p className="text-aside leading-snug text-faint">
        An account is just an email and a password — used for signing in,
        nothing else. The group sees your name, not your email.{" "}
        <Link
          href="/trust"
          className="text-faint underline underline-offset-2 hover:text-pine"
        >
          How we treat your stuff
        </Link>
      </p>
    </div>
  );
}
