import type { ReactNode } from "react";
import { LockIcon } from "@/components/icons";

/**
 * The trip page's one section primitive: a stencil caption with a hairline
 * running off to the right margin, and — optionally — a note or a quiet
 * control sitting at the far end of that rule.
 *
 * It was already the app's own idiom (it lived inside `(tabs)/page.tsx` as
 * the Lists tab's scope headings); the Kit List composition pass promoted it
 * to *the* way a section opens, so a trip page reads as one ruled document
 * rather than a stack of bordered panels. A section is now: this caption,
 * then its content directly on the paper. No fill, no outline, no radius —
 * per AGENTS.md, radius is reserved for a device screen, an avatar or a pill
 * control, never a section container.
 */
export function SectionHeader({
  title,
  note,
  tone = "quiet",
  locked = false,
  icon,
  trailing,
}: {
  title: string;
  /** Reads as "TITLE — note", lower-case, after the caption. */
  note?: string;
  /** `pine` is for a section that's asking something of you. */
  tone?: "quiet" | "pine";
  /** A padlock ahead of the title — a section only this person can see. */
  locked?: boolean;
  /**
   * A glyph ahead of the title, sized by the caller (`h-3.5 w-3.5` matches
   * the caption's own optical weight). /ops uses it — a gauge cluster's
   * captions are read as instrument labels, and the icon is what makes them
   * findable while scanning. Everywhere else omits it, and a section that
   * would need one invented is better left without.
   */
  icon?: ReactNode;
  /**
   * Sits at the end of the rule: a count ("7 of 8 still to join"), a quiet
   * dismiss ("Not now"), a talk chip. Anything louder than that belongs
   * under the caption, not on it.
   */
  trailing?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      {/* Wrapping matters here: at 320px a two-word title and a note in one
          flex line broke mid-title, leaving the note riding up beside the
          second word. The title never breaks; the note drops below it. */}
      <h2
        className={`stencil flex min-w-0 flex-wrap items-center gap-x-1.5 ${tone === "pine" ? "text-pine" : "text-faint"}`}
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          {locked && <LockIcon className="h-[13px] w-[13px]" />}
          {icon}
          {title}
        </span>
        {note && <span className="normal-case text-faint">— {note}</span>}
      </h2>
      <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
      {trailing && <div className="shrink-0">{trailing}</div>}
    </div>
  );
}
