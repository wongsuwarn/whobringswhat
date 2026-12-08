"use client";

import Link from "next/link";
import { LogoLockup } from "@/components/Logo";

/**
 * The branded 500. Every write in this app goes through an RPC that throws on
 * failure, so without this boundary a network blip or a Supabase hiccup lands
 * on Next's raw crash screen — at exactly the moment someone deserves calm.
 * The error itself is deliberately not shown: it's a server digest, useless
 * to the reader, and "try again" genuinely is the fix for the transient
 * failures that reach here.
 */
export default function ErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-md px-6 py-16">
      <div className="mb-4 flex justify-center">
        <LogoLockup size={22} />
      </div>
      <main
        id="main-content"
        tabIndex={-1}
        className="border-t border-hairline-strong pt-6"
      >
        <h1 className="text-[26px] font-bold text-ink">
          Something went wrong on our end
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          Not your doing — nothing you had has been lost. Trying again usually
          sorts it.
        </p>
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-full bg-pine px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-lg border border-hairline-strong px-4 py-2.5 text-[14px] font-medium text-ink transition-colors hover:border-pine hover:text-pine"
          >
            Your events
          </Link>
        </div>
      </main>
      <p className="mt-4 text-center text-[12.5px] text-faint">
        Still stuck?{" "}
        <a
          href="mailto:hello@wepacktogether.com"
          className="text-muted underline underline-offset-2 hover:text-pine"
        >
          hello@wepacktogether.com
        </a>
      </p>
    </div>
  );
}
