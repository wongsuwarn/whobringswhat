"use client";

import { useState } from "react";
import { copyText, useCanShare } from "@/lib/share-support";

/**
 * The "Share what's still needed" control — a sibling to InviteLink, not a
 * generalisation of it. InviteLink shows one path in a field that flips to
 * "Link copied!"; a digest has no single path to show there, so this is
 * button-only, sharing only the copy-fallback and feature-detection logic.
 */
export function ShareDigestButton({
  text,
  shareTitle,
}: {
  /** Fully assembled server-side — see buildShareDigest(). */
  text: string;
  /** Passed to navigator.share as `title`. */
  shareTitle: string;
}) {
  const [copied, setCopied] = useState(false);
  const canShare = useCanShare();

  const flip = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      aria-live="polite"
      onClick={() => {
        if (canShare) {
          navigator
            .share({ title: shareTitle, text })
            // A cancelled share sheet isn't a failure worth falling back
            // from — only an actual inability to share is.
            .catch((err) => {
              if (err instanceof Error && err.name === "AbortError") return;
              copyText(text, flip);
            });
          return;
        }
        copyText(text, flip);
      }}
      className="shrink-0 rounded-lg bg-pine px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-pine-deep"
    >
      {copied
        ? "Copied!"
        : canShare
          ? "Share what's still needed"
          : "Copy what's still needed"}
    </button>
  );
}
