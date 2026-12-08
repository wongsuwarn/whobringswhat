/**
 * The Kit List — the marketing system's building blocks, shared by
 * `Landing.tsx` (the signed-out front door) and `/how-it-works` (the
 * explainer an invite-link user can still reach once signed in). Both pages
 * render the same world; see `docs/landing-redesign/concepts.md` §Decision 2.
 *
 * Two rules govern everything in this file.
 *
 * 1. RULES, NOT CARDS. Radius is reserved for the three things that are
 *    genuinely round — a device screen, an avatar, a pill button. Everything
 *    else is square and divided by a hairline. That single rule is most of
 *    what stops a marketing page reading as a dashboard.
 *
 * 2. THE NOTATION IS PIXEL-HONEST. Every dot, meter segment and chip below
 *    is copied from `ItemRow.tsx` at its real size and real tokens, because
 *    the notation is the product. Specifically, and each of these is a rule
 *    the page is not allowed to break:
 *
 *    - Someone else's settled commitment is a SOLID MUTED DOT — never a tick,
 *      visible status word or strikethrough. Packed status is masked per
 *      viewer (`items_visible`, AGENTS.md), so a non-claimant genuinely cannot
 *      tell "claimed" from "packed" apart; drawing a tick there would show the
 *      mock knowing something a real viewer couldn't. The tick
 *      (`state="packed"`) is only ever the viewer's own row, or a solo list
 *      where there is nobody to mask from.
 *    - An offer keeps the AMBER GAP RING and adds a dashed offer chip. It never
 *      closes a gap: `itemProgress()` counts commitments only. A dashed left
 *      status ring is reserved for `not_needed`.
 *    - An uncommitted gap is the AMBER RING ITSELF. There is no
 *      "Needs someone" pill on a row any more — `ItemRow.tsx` retired it
 *      when the status dot took the job over; the words survive only as a
 *      filter chip label in `GroupControls.tsx`. Once someone has committed
 *      part of a quantity, the row shows "N more needed" instead.
 *    - An uncovered meter segment is `bg-amber-soft` with an amber outline,
 *      not a faint tint of the brand colour.
 *
 * 3. No invented anything: no user counts, no testimonials, no template fork
 *    counts, no review scores. Mock content comes from the seeded sample trip
 *    (Lake District) and sample event (backyard barbecue).
 */

import type { ReactNode } from "react";
import { HandArrow } from "@/components/icons";

/* ------------------------------------------------------------------ *
 * Structure
 * ------------------------------------------------------------------ */

/**
 * A section divider. Draws itself across on scroll where the browser
 * supports scroll-driven animation; otherwise it is simply a line, which is
 * what the HTML renders.
 */
export function Rule({
  strong = false,
  className = "",
}: {
  strong?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`rule-draws origin-left ${
        strong ? "h-px bg-rule-strong" : "h-px bg-hairline-strong"
      } ${className}`}
    />
  );
}

/**
 * One entry on the kit list — the page's section primitive. A number in the
 * tick column, a statement in the display face, and an optional lead
 * sentence. The number is decorative (the heading carries the meaning), so
 * it is `aria-hidden` and the real `<h2>` is the statement.
 */
export function Entry({
  n,
  eyebrow,
  eyebrowClassName = "text-faint",
  statement,
  lead,
  children,
  className = "",
}: {
  n: string;
  eyebrow?: string;
  /** Reuses an existing token (e.g. `text-amber-deep`, as the hero eyebrow
   *  does) to give one entry's eyebrow more weight than its neighbours' —
   *  never a new colour. */
  eyebrowClassName?: string;
  statement: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      <Rule strong />
      <div className="grid gap-x-6 gap-y-3 pt-4 sm:grid-cols-[3.5rem_1fr] sm:gap-y-4 sm:pt-7">
        {/* The numbered spine. From `sm:` the number sticks to the top of
            the viewport for as long as its own entry is the one straddling
            it, and goes to ink while it's stuck — so the dark number is
            always the entry you're reading, and there is never more than
            one. `sm:self-start` is what gives it room to travel: a
            stretched grid item already fills its area and has nowhere to
            stick to.

            No JavaScript and no observer. "Is this stuck?" is asked in CSS
            (`spine-slot` is a `scroll-state` container; `spine-n` answers
            the query — globals.css), which is exact where a scroll-progress
            guess is not: percentage ranges can't know how tall a given
            entry is, and lit two numbers at once on the short ones. An
            engine without scroll-state containers just renders the quiet
            number it always did. */}
        <p
          aria-hidden="true"
          className="spine-slot stencil pt-1 sm:sticky sm:top-6 sm:self-start sm:text-[0.8125rem]"
        >
          <span className="spine-n text-faint">{n}</span>
        </p>
        <div className="min-w-0">
          {eyebrow ? (
            <p className={`stencil mb-2 ${eyebrowClassName}`}>{eyebrow}</p>
          ) : null}
          {/* `text-balance` because a statement's wrap point is a property
              of the face, and the face changed: Hanken Grotesk sets these
              wider than the condensed display serif it replaced, which left
              "…walking out of the / door." with one word on its own line at
              desktop. Balancing splits the lines evenly instead of filling
              the first — and it fixed the mobile stubs the old face already
              had ("Three steps to a list everyone can / use.") rather than
              only the one this change introduced. A single-line statement
              is unaffected, a forced `block` break inside one still breaks
              where it says, and an engine without `text-wrap: balance`
              falls back to ordinary wrapping. */}
          <h2 className="font-display text-statement font-semibold text-balance text-ink">
            {statement}
          </h2>
          {lead ? (
            <p className="mt-3 max-w-[46ch] text-lead text-faint">{lead}</p>
          ) : null}
          {children}
        </div>
      </div>
    </section>
  );
}

/**
 * A note in the margin, in the hand-drawn marker idiom. Unlike the old
 * page's version this is not `lg:`-only decoration: below `sm:` it sits
 * inline under what it annotates with the arrow rotated up, so a phone
 * visitor gets the annotation too.
 *
 * `stackedUntil` names the breakpoint at which the note stops being stacked
 * *under* its target and moves beside it — which is the same breakpoint at
 * which the arrow must stop pointing up and start pointing right. The
 * default `sm` is the ordinary in-flow note (Landing's household/offline
 * asides, how-it-works' offline aside), unchanged. `lg` is for a note whose
 * layout only puts it in a margin at `lg:` — today, the hero's two overlay
 * markers, which through the whole tablet band still sit stacked in the
 * gutter below the mockup while a `sm:rotate-0` arrow pointed right at
 * nothing.
 *
 * In the `lg` mode the up arrow is `HandArrow`'s own `variant="up"` (a 20x44
 * viewBox), not the swoop turned a quarter turn. A rotation leaves the
 * element's *layout* box the swoop's 32x16 while the mark renders ~34px
 * tall, so it overflows ~9px above and below its slot and tangles with
 * whatever is stacked next to it — measured at 390px, where the two hero
 * markers' arrows ran into each other's lines. Two elements rather than one
 * because a viewBox cannot be swapped by a class.
 */
export function Marginal({
  children,
  className = "",
  stackedUntil = "sm",
}: {
  children: ReactNode;
  className?: string;
  stackedUntil?: "sm" | "lg";
}) {
  return (
    <p
      className={`mt-2 flex items-start gap-1.5 text-aside italic leading-snug text-faint ${className}`}
    >
      {stackedUntil === "lg" ? (
        <>
          <HandArrow
            variant="up"
            className="h-7 w-4 flex-none lg:hidden"
            aria-hidden="true"
          />
          <HandArrow
            className="mt-0.5 hidden h-4 w-8 flex-none lg:block"
            aria-hidden="true"
          />
        </>
      ) : (
        <HandArrow
          className="mt-0.5 h-4 w-8 flex-none -rotate-[100deg] sm:rotate-0"
          aria-hidden="true"
        />
      )}
      <span>{children}</span>
    </p>
  );
}

/** One numbered step in the walkthrough. */
export function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2.5 border-t border-hairline-strong pt-3.5 sm:gap-3 sm:pt-4">
      <p className="stencil text-amber-deep">Step {n}</p>
      <p className="font-display text-entry font-semibold text-ink">
        {title}
      </p>
      {children}
    </div>
  );
}

/** A headed column in an unnumbered trio — a `Step` with no ordinal, for
 *  things that aren't performed in sequence. */
export function Panel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t border-hairline-strong pt-4">
      <p className="font-display text-entry font-semibold text-ink">
        {title}
      </p>
      {children}
    </div>
  );
}

/**
 * The one white surface in the system: a scrap of the real app laid on the
 * paper. Deliberately rare — it is what makes "this is the product" read as
 * a change of material rather than another card.
 *
 * `bleed` gives it a SECOND, mobile-only composition (captain decision,
 * 2026-08-08, direction B of `data/wpt-landing-mobile-visual-proposal`):
 * below `sm:` the frame loses its side rules and reaches the phone's edges,
 * so white reads as "a screen" rather than as one more box of small type.
 * This is NOT a new material and does not break RULES, NOT CARDS — it is
 * literally the app's own "ruled, still-white field" shape from the Kit List
 * rollout (`border-t-2 border-t-ink`, hairline bottom, no side border, no
 * radius; see AGENTS.md slices 6/7, `GroupSections`/`MineRow`). From `sm:`
 * every bleeding screen reverts to exactly the inset frame it has always
 * been — a 400px `Screen` inside an 1,100px measure is already right there,
 * so desktop and tablet are untouched.
 *
 * `joinTop` is how two bleeding screens become ONE picture on a phone: the
 * second half swaps its ink top rule for a single strong rule and the grid
 * drops its mobile gap, so the pair renders as ink-rule / half / rule / half
 * / hairline instead of two boxes with paper and a paragraph between them.
 * That is the whole of the comparison argument in entries 04 and 05, which
 * stacking had quietly destroyed.
 */
export function Screen({
  children,
  label,
  bleed = false,
  joinTop = false,
  className = "",
}: {
  children: ReactNode;
  label?: string;
  bleed?: boolean;
  joinTop?: boolean;
  className?: string;
}) {
  /* Every `sm:` side is restated explicitly — width and colour, per side —
     rather than leaning on `sm:border sm:border-rule-strong` to out-cascade
     the mobile `border-t-2`/`border-t-ink`. Both are single-class selectors
     in one layer, so that would rest on Tailwind's emission order rather
     than on anything the markup says. */
  const frame = bleed
    ? `-mx-5 bg-surface border-b border-b-hairline-strong ${
        joinTop
          ? "border-t border-t-rule-strong"
          : "border-t-2 border-t-ink"
      } sm:mx-0 sm:border sm:border-rule-strong sm:border-t sm:border-t-rule-strong sm:border-b sm:border-b-rule-strong`
    : "border border-rule-strong bg-surface";
  const pad = bleed ? "px-5 sm:px-3" : "px-3";

  return (
    <div className={`${frame} ${className}`}>
      {label ? (
        <p
          className={`stencil border-b border-hairline ${pad} py-1.5 text-faint`}
        >
          {label}
        </p>
      ) : null}
      <div className={`${pad} py-1`}>{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * The notation — copied from ItemRow.tsx at real size and real tokens
 * ------------------------------------------------------------------ */

export type RowState =
  /** The viewer's own packed item, or a solo list with nobody to mask from. */
  | "packed"
  /** Someone else has it settled. Masked: solid dot, no visible status word. */
  | "covered"
  /** Someone has committed, but the item is not settled yet. */
  | "claimed"
  /** Needed, nobody committed. Also used when a spare is on offer. */
  | "gap"
  /** Deliberately skipped; the only state with a dashed left ring. */
  | "not_needed"
  /** Nothing claimed and no gap to flag (solo, or quantity met). */
  | "open";

const MARK: Record<RowState, string> = {
  packed: "bg-ok text-white",
  covered: "bg-muted",
  claimed: "border-2 border-ok bg-ok-soft",
  gap: "border-2 border-amber-deep bg-amber-soft",
  not_needed: "border border-dashed border-hairline-strong",
  open: "border-2 border-hairline-strong",
};

/** The words behind each mark, for anyone reading with a screen reader —
 *  the same strings `ItemRow.tsx`'s `statusLabel()` produces. */
const MARK_LABEL: Record<RowState, string> = {
  packed: "Sorted",
  covered: "Sorted",
  claimed: "Claimed",
  gap: "Not yet packed — needs someone",
  not_needed: "Not this item",
  open: "Not yet packed",
};

/**
 * One row of a packing list, with the current app's row anatomy:
 *
 * - the one dominant claimant signal bookends line 1 at the trailing edge;
 * - meters, gaps, offers and per-item badges share a right-aligned line 2;
 * - both lines wrap independently rather than leaving claimant chips under
 *   the title at the leading edge (the pre-#200 app layout).
 *
 * ── TWO SCALES, ONE ANATOMY ──────────────────────────────────────────
 * From `sm:` this renders at exactly the compact scale it always has — a
 * 20px mark, a 15px name — because a 400px screen inside an 1,100px measure
 * is already a picture at that size.
 *
 * BELOW `sm:` every dimension steps up to the app's own: a 26px mark, a 17px
 * name, full-size avatars, meters and chips. The reason is mechanical rather
 * than aesthetic (captain decision, 2026-08-08, direction B of
 * `data/wpt-landing-mobile-visual-proposal`): `--text-lead` clamps to 17px at
 * 390px, so a 15px row title is *smaller than the paragraph beside it*, and
 * a specimen made of type smaller than the prose it is meant to out-argue
 * loses every time. 17px is parity, not a bump.
 *
 * Nothing new is drawn at either scale. Same marks, same chips, same tokens,
 * same wrap behaviour — the notation stays pixel-honest with `ItemRow.tsx`
 * (rule 2 in this file's header), which is also why the title group takes a
 * mobile `basis` rather than a bare `flex-1`: the real row wraps the claimant
 * group onto its own line instead of squeezing the item name (`topRowRest`,
 * AGENTS.md), and a plain `flex-1` shrinks the title first.
 */
export function KitRow({
  state,
  title,
  quantity,
  dominant,
  line2,
  meter,
  badges,
  trailing,
  row,
  className = "",
  markClassName = "",
}: {
  state: RowState;
  title: string;
  /** The "need 3" count — a solo fact, shown on any trip. */
  quantity?: number;
  /** The current row's single claimant or claimant cluster on line 1. */
  dominant?: ReactNode;
  /** Coverage and conversation facts on the right-aligned second line. */
  line2?: ReactNode;
  meter?: { committed: number; needed: number };
  /** Per-item facts such as pack-last and charge state, also on line 2. */
  badges?: ReactNode;
  /** A non-item action (for example, a gear suggestion's Add link). */
  trailing?: ReactNode;
  /** Stagger index for the hero's landing animation. */
  row?: number;
  /** Scoped hooks for composed marketing specimens. They may change focus
   *  or the rendered mark, but never the row's product anatomy. */
  className?: string;
  markClassName?: string;
}) {
  const hasSecondary = Boolean(badges || meter || line2);

  return (
    <div
      className={`flex items-start gap-3 border-b border-hairline py-3.5 last:border-b-0 sm:gap-2.5 sm:py-2.5 ${
        row === undefined ? "" : "lands"
      } ${className}`}
      style={row === undefined ? undefined : ({ "--row": row } as React.CSSProperties)}
    >
      <span
        className={`mt-px inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full sm:mt-0.5 sm:h-[20px] sm:w-[20px] ${MARK[state]} ${markClassName}`}
      >
        {state === "packed" ? (
          <svg viewBox="0 0 20 20" className="h-4 w-4 sm:h-3 sm:w-3" aria-hidden="true">
            <path
              d="M5 10.5l3.2 3.2L15 7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
        <span className="sr-only">{MARK_LABEL[state]}</span>
      </span>

      <div className="min-w-0 flex-1">
        <div
          data-kit-row-primary=""
          className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3 gap-y-1.5 sm:gap-y-1"
        >
          <div className="flex min-w-0 flex-1 basis-[11rem] items-baseline gap-2 sm:basis-auto">
            <span
              /* Packed and covered rows are quiet, not struck through. Only
                 a deliberately skipped item gets the current app's strike. */
              className={`text-[17px] font-medium sm:text-[15px] ${
                state === "not_needed"
                  ? "text-faint line-through"
                  : state === "packed" || state === "covered" || state === "claimed"
                    ? "text-faint"
                    : "text-ink"
              }`}
            >
              {title}
            </span>
            {quantity && quantity > 1 ? (
              <span className="stencil shrink-0 text-faint">need {quantity}</span>
            ) : null}
          </div>

          {dominant || trailing ? (
            <span className="ml-auto flex shrink-0 items-center gap-2 pt-0.5">
              {dominant ? (
                <span data-kit-row-dominant="" className="fills-in inline-flex">
                  {dominant}
                </span>
              ) : null}
              {trailing}
            </span>
          ) : null}
        </div>

        {hasSecondary ? (
          /* The whole answer line arrives as one thing. Keeping the motion
             on this wrapper means its meter, offer and gap resolve together,
             while a promoted claimant resolves in the line-1 slot above. */
          <div
            data-kit-row-secondary=""
            className="fills-in mt-2 flex flex-wrap items-center justify-end gap-2 sm:mt-1.5 sm:gap-1.5"
          >
            {badges}
            {meter ? <Meter {...meter} /> : null}
            {line2}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The coverage meter: one segment per needed unit. Committed segments are
 *  ok-green; the rest are amber-soft with an amber outline — the same tokens
 *  the real `QuantityMeter` uses, not a tint of the brand colour. */
export function Meter({
  committed,
  needed,
}: {
  committed: number;
  needed: number;
}) {
  return (
    <span
      className="inline-flex items-center gap-[4px] sm:gap-[3px]"
      title={`${committed} of ${needed} covered`}
    >
      {Array.from({ length: Math.min(needed, 8) }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          style={{ "--seg": i } as React.CSSProperties}
          className={`h-2 w-[18px] origin-left rounded-full sm:h-1.5 sm:w-3.5 ${
            i < committed
              ? "seg-fills bg-ok"
              : "bg-amber-soft outline outline-1 outline-amber-line"
          }`}
        />
      ))}
    </span>
  );
}

/** A small secondary fact such as "back home" or "you usually bring this".
 *  Current list rows do not add visible "covered" / "packed" status words. */
export function Settled({ children }: { children: ReactNode }) {
  return <span className="stencil text-muted">{children}</span>;
}

/** "Nadia's bringing it" — a real commitment chip. */
export function Bringing({
  name,
  colour,
  qty,
  pinRight = false,
}: {
  name: string;
  colour: string;
  qty?: number;
  /** On line 1, keep the avatar at the row's fixed right edge. */
  pinRight?: boolean;
}) {
  return (
    <span
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-ok-soft py-0.5 text-[13px] font-medium text-ok-deep sm:h-6 sm:text-[12px] ${
        pinRight
          ? "flex-row-reverse pl-2.5 pr-0.5 sm:pl-2"
          : "pl-0.5 pr-2.5 sm:pr-2"
      }`}
    >
      <Initial colour={colour}>{name.charAt(0)}</Initial>
      {name}&rsquo;s bringing it{qty && qty > 1 ? ` · ${qty}` : ""}
    </span>
  );
}

/** "Callum has a spare — take them up?" — dashed, because an offer is a
 *  question, not a commitment, and never closes a gap. */
export function SpareOnOffer({
  name,
  colour,
  askable = true,
}: {
  name: string;
  colour: string;
  askable?: boolean;
}) {
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-hairline-strong py-0.5 pl-0.5 pr-2.5 text-[13px] text-muted sm:h-6 sm:pr-2 sm:text-[12px]">
      <Initial colour={colour}>{name.charAt(0)}</Initial>
      {name} has a spare{askable ? " — take them up?" : ""}
    </span>
  );
}

/** The claimant chip on a masked row: an avatar and a name, no verb — all a
 *  non-claimant is allowed to know. */
export function CoveredBy({
  name,
  colour,
}: {
  name: string;
  colour: string;
}) {
  return (
    <span className="inline-flex shrink-0 flex-row-reverse items-center gap-1.5 text-[13px] font-medium text-muted sm:gap-1 sm:text-[12px]">
      <Initial colour={colour}>{name.charAt(0)}</Initial>
      {name}
    </span>
  );
}

/** "1 more needed" — the row's gap chip once part of a quantity is covered.
 *  Amber at text weight so it clears WCAG AA (the product token is 4.42:1). */
export function MoreNeeded({ n }: { n: number }) {
  return (
    <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-amber-soft px-2.5 text-[13px] font-semibold text-amber-deep sm:h-6 sm:px-2 sm:text-[12px]">
      {n} more needed
    </span>
  );
}

/** The "last" pill — can't be packed until you're walking out of the door. */
export function PackLast() {
  return (
    <span className="stencil inline-flex h-7 shrink-0 items-center rounded-full bg-amber-soft px-2 text-amber-deep sm:h-6 sm:px-1.5">
      pack last
    </span>
  );
}

/** A small coloured initial, the same idiom as the real `Avatar`. */
export function Initial({
  colour,
  children,
}: {
  colour: string;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-[11px] font-bold text-white sm:h-5 sm:w-5 sm:text-[9px]"
      style={{ backgroundColor: colour }}
    >
      {children}
    </span>
  );
}

/** The charge-state bolt: an unfilled outline reads as "needs charging". */
export function Bolt() {
  return (
    <svg
      viewBox="0 0 20 20"
      className="h-5 w-5 flex-none text-amber-deep sm:h-4 sm:w-4"
      role="img"
    >
      <title>Needs charging</title>
      <path d="M11 2L4 11h4.5L9 18l7-9h-4.5z" fill="currentColor" />
    </svg>
  );
}

/* ------------------------------------------------------------------ *
 * THE LEDGER — the hero's three facts, each led by its glyph
 *
 * These used to be set inline in the middle of the lead sentence, so that
 * reading the pitch taught the notation. Founder review, 2026-08-01: the
 * idea holds but the execution didn't — a glyph landing against a comma
 * ("Nadia's got the tent ●, three sleeping bags…") reads as a typo. So the
 * sentence introduces, and the facts are set as rows the way the product
 * draws them: glyph first, in its own column, never against punctuation.
 *
 * The glyphs are `aria-hidden` and carry no screen-reader label of their
 * own — each line's words already say exactly what its glyph says, which is
 * the point of the notation, so a label would only read it twice.
 * ------------------------------------------------------------------ */

/** The hero's three-line ledger. `<ul>` because it is a list of facts. */
export function Ledger({ children }: { children: ReactNode }) {
  return <ul className="mt-5 space-y-2.5">{children}</ul>;
}

/**
 * One ledger line. The glyph sits in a fixed 3rem column — the exact width
 * of a three-segment meter — so a dot, a meter and a ring all start on the
 * same vertical, and the column reads as the product's tick column does.
 */
export function LedgerLine({
  glyph,
  children,
}: {
  glyph: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3 text-lead text-ink sm:gap-4">
      {/* Height of one line of the text beside it, so the glyph is centred
          against the first line however the line wraps. */}
      <span
        aria-hidden="true"
        className="flex h-[1.55em] w-12 flex-none items-center"
      >
        {glyph}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

export function LedgerMark({
  state,
  resolves,
}: {
  state: RowState;
  /**
   * Which beat of the hero's one-shot load animation this glyph takes, if
   * any. `"fills"` is a dot taking ink; `"stays-empty"` is a ring that
   * arrives and then simply doesn't resolve — the honest half of what the
   * hero says, and the reason the sequence ends on the mallet.
   */
  resolves?: "fills" | "stays-empty";
}) {
  return (
    <span
      className={`inline-flex h-[18px] w-[18px] items-center justify-center rounded-full ${
        resolves === "fills"
          ? "ink-fills "
          : resolves === "stays-empty"
            ? "ring-lands "
            : ""
      }${MARK[state]}`}
    >
      {state === "packed" ? (
        <svg viewBox="0 0 20 20" className="h-2.5 w-2.5" aria-hidden="true">
          <path
            d="M5 10.5l3.2 3.2L15 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </span>
  );
}

export function LedgerMeter({
  committed,
  needed,
  resolves = false,
}: {
  committed: number;
  needed: number;
  /** Take a beat in the hero's load animation: the committed segments fill
   *  in order and then stop, honestly, on two of three. The uncovered
   *  segment is never animated — it is the thing being said. */
  resolves?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-[3px]">
      {Array.from({ length: needed }, (_, i) => (
        <span
          key={i}
          style={resolves ? ({ "--seg": i } as React.CSSProperties) : undefined}
          className={`h-1.5 w-3.5 rounded-full ${
            i < committed
              ? `bg-ok ${resolves ? "origin-left seg-fills-in" : ""}`
              : "bg-amber-soft outline outline-1 outline-amber-line"
          }`}
        />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ *
 * Odds and ends
 * ------------------------------------------------------------------ */

/** One bubble in a mocked group-chat thread. Generic on purpose — no real
 *  messenger's interface is imitated — and peopled only by the invented
 *  sample circle. */
export function ChatMsg({
  name,
  colour,
  tone = "board",
  step,
  children,
}: {
  name: string;
  colour: string;
  /** Which ground the thread is sitting on — the dark band (`board`) or the
   *  paper (`paper`). Passing the wrong one is a contrast bug, not a style
   *  preference, so it's a prop rather than something each call site
   *  hand-rolls. */
  tone?: "board" | "paper";
  /** Position in the thread's scroll-driven arrival sequence. The confusion
   *  lands one message at a time as the section is scrolled into, so the
   *  answered list beside it reads as the reply. Omit for a static bubble. */
  step?: number;
  children: ReactNode;
}) {
  return (
    <span
      className={`block max-w-[92%] ${step === undefined ? "" : "chat-lands"}`}
      style={
        step === undefined
          ? undefined
          : ({ "--step": step } as React.CSSProperties)
      }
    >
      <span
        className="mb-0.5 block text-[11px] font-semibold"
        style={{ color: colour }}
      >
        {name}
      </span>
      <span
        className={`inline-block rounded-[1rem] rounded-tl-md px-3 py-1.5 text-[14px] leading-snug ${
          tone === "board"
            ? "bg-rule-board text-paper"
            : "bg-paper-deep text-ink"
        }`}
      >
        {children}
      </span>
    </span>
  );
}

/** A row in the template picker. No fork counts — "used 12×" on a mocked row
 *  is invented social proof. */
export function PickerRow({ title }: { title: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-hairline py-3 last:border-b-0 sm:py-2">
      <span className="min-w-0 truncate text-[16px] text-ink sm:text-[14px]">
        {title}
      </span>
      <span className="stencil flex-none text-pine">Add</span>
    </div>
  );
}

/**
 * The marker arrow now lives in `icons.tsx` — the app draws it too (once,
 * on the trip page's first-time aside), and an app component importing from
 * a marketing file would be the wrong direction. Re-exported so every
 * marketing call site is unchanged.
 */
export { HandArrow };

/** The invented sample circle's avatar colours, kept in one place so the
 *  same person is the same colour everywhere on the page. */
export const CAST = {
  nadia: "#a04d5e",
  sophie: "#2e6b5e",
  callum: "#5a6455",
  rohan: "#7a5230",
  you: "#4f7085",
} as const;
