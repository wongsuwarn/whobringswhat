"use client";

import { useState } from "react";
import { ShareIcon } from "@/components/icons";
import { copyText, useCanShare } from "@/lib/share-support";

/**
 * The invite row's link + copy button as one island, so a successful copy can
 * flip the whole field to "Link copied!" — feedback you can't miss — not just
 * a word on the button.
 *
 * The main button always copies — one tap, works identically on every
 * device, no OS sheet in the way. On a share-capable device a small
 * secondary icon button sits beside it and opens `navigator.share`, for
 * anyone who'd rather hand the link straight to WhatsApp/Messages/etc.
 * (captain decision 2026-08-01: the share sheet replacing copy outright,
 * shipped in 2bf4ab3, buried the copy action real users reach for most).
 *
 * Also carries the short invite code, which is the same affordance wearing a
 * different noun: pass `value` (the code) and `noun="Code"`. A bare code
 * skips the share button entirely — navigator.share wants a URL to be worth
 * anything, and "AB321" landing in WhatsApp with no trip attached is worse
 * than the link the row above it already offers. Copy is the honest verb for
 * something you're about to read out anyway.
 */
export function InviteLink({
  path,
  value,
  noun = "Link",
  codeClassName,
  shareTitle,
  shareText,
  shareButtonClassName = "inline-flex shrink-0 items-center justify-center rounded-lg border border-hairline-strong p-2 text-muted transition-colors hover:border-pine hover:text-pine",
}: {
  /** What's shown in the field, and — unless `value` says otherwise — what's copied, resolved against the current origin. */
  path: string;
  /** Copied verbatim instead of `origin + path`. Set it for anything that isn't a URL. */
  value?: string;
  /** The noun in "Link copied!" / "Copy link". */
  noun?: string;
  /** Styling for the link field, minus its text colour (this owns that so the
      copied "text-ok" reliably wins). */
  codeClassName: string;
  /** Passed to navigator.share as `title` — e.g. the trip/event name. */
  shareTitle?: string;
  /** Passed to navigator.share as `text` — a one-line invite framing, sent
      alongside the link rather than baked into it. */
  shareText?: string;
  /** Styling for the secondary share icon button — each call site's own
      layout (loud card, quiet row, detail row) can size/space it
      differently; defaults to a bordered square icon button. */
  shareButtonClassName?: string;
}) {
  const [copied, setCopied] = useState(false);
  const canShare = useCanShare() && value === undefined;

  const flip = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const resolvedUrl = () => `${window.location.origin}${path}`;

  return (
    <>
      <code
        aria-live="polite"
        className={`${codeClassName} ${copied ? "font-medium text-ok" : "text-muted"}`}
      >
        {copied ? `${noun} copied!` : path}
      </code>
      <button
        type="button"
        onClick={() => copyText(value !== undefined ? value : resolvedUrl(), flip)}
        className="shrink-0 rounded-lg bg-pine px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-pine-deep"
      >
        {/* The field flips to "<noun> copied!" on success — the button saying
            it too would be saying it twice, so it stays put. */}
        {`Copy ${noun.toLowerCase()}`}
      </button>
      {canShare && (
        <button
          type="button"
          onClick={() => {
            const url = resolvedUrl();
            navigator
              .share({ title: shareTitle, text: shareText, url })
              // A cancelled share sheet isn't a failure worth falling back
              // from — only an actual inability to share is.
              .catch((err) => {
                if (err instanceof Error && err.name === "AbortError") return;
                copyText(url, flip);
              });
          }}
          aria-label={`Share ${noun.toLowerCase()}`}
          title="Share"
          className={shareButtonClassName}
        >
          <ShareIcon className="h-4 w-4" />
        </button>
      )}
    </>
  );
}
