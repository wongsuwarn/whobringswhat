"use client";

import Link from "next/link";
import "./globals.css";

/**
 * The boundary of last resort — reached only when the root layout itself
 * throws, which is why it must render its own <html> and <body> and can't
 * assume fonts, components, or anything else survived. Same calm message as
 * error.tsx, self-contained.
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-canvas text-ink">
        <a
          href="#main-content"
          className="absolute left-4 top-0 z-50 -translate-y-full rounded-lg border border-hairline-strong bg-surface px-4 py-2.5 text-[14px] font-semibold text-ink shadow-sm focus:translate-y-4 focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-canvas"
        >
          Skip to content
        </a>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-md px-6 py-16"
        >
          <div className="border-t border-hairline-strong pt-6">
            <h1 className="text-[24px] font-bold text-ink">
              Something went wrong on our end
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-muted">
              Not your doing — nothing you had has been lost. Trying again
              usually sorts it.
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
          </div>
          <p className="mt-4 text-center text-[12.5px] text-faint">
            Still stuck?{" "}
            <a
              href="mailto:hello@wepacktogether.com"
              className="text-muted underline underline-offset-2 hover:text-pine"
            >
              hello@wepacktogether.com
            </a>
          </p>
        </main>
      </body>
    </html>
  );
}
