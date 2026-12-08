/**
 * The marketing pages' dinner specimens — static, server-only, no hooks.
 * `Landing.tsx` and `/how-it-works` both draw from here so the two pages show
 * one dinner the same way. Nothing imports a client component: both pages
 * must render complete with JavaScript off.
 *
 * The notation is the app's own, so a visitor who signs up meets the same
 * marks they were shown: someone else's promise is a solid muted dot, a gap
 * is the rust ring, and an idea nobody has promised is the dotted "empty
 * place setting" from `SuggestionMark`. Numbers come from the seeded sample
 * dinner (`create_demo_dinner`, migration 0123) or from the hero's own three
 * example lines — never invented totals.
 */

import type { ReactNode } from "react";
import { SuggestionMark } from "@/components/SuggestionMark";

/** A printed menu card: white, one fine rule, the dinner's name set in the
 *  display face. Radius-free on purpose — a card on a cloth, not a widget. */
export function MenuCard({
  title,
  meta,
  children,
  className = "",
}: {
  title: string;
  meta: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure
      className={`border border-hairline-strong bg-surface px-5 pb-5 pt-6 shadow-[0_1px_0_var(--color-hairline)] sm:px-7 sm:pb-7 sm:pt-7 ${className}`}
    >
      <p className="stencil text-faint">{meta}</p>
      <p className="mt-2 font-display text-[26px] font-semibold leading-tight text-ink sm:text-[28px]">
        {title}
      </p>
      <div className="mt-4 h-px bg-hairline-strong" aria-hidden="true" />
      {children}
    </figure>
  );
}

/** One course on the card. Course names are the menu's own headings. */
export function Course({
  name,
  tally,
  children,
}: {
  name: string;
  tally?: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-5 first:mt-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-display text-[19px] font-medium text-ink">{name}</p>
        {tally && (
          <p className="stencil tabular-nums text-faint">{tally}</p>
        )}
      </div>
      <ul className="mt-1.5">{children}</ul>
    </div>
  );
}

type DishState = "promised" | "gap" | "idea";

/** Rows mirror `ItemRow`'s marks at their real size. */
function DishMark({ state }: { state: DishState }) {
  if (state === "idea") return <SuggestionMark />;
  return (
    <span
      aria-hidden="true"
      className={`h-[18px] w-[18px] flex-none rounded-full ${
        state === "promised"
          ? "bg-muted"
          : "border-2 border-amber-deep bg-amber-soft"
      }`}
    />
  );
}

/**
 * A dish line with a dotted leader running to whoever's bringing it, the way
 * a printed menu runs a dish to its price. A gap runs to "nobody yet" in rust.
 */
export function Dish({
  name,
  who,
  state = "promised",
  note,
}: {
  name: string;
  who?: string;
  state?: DishState;
  note?: string;
}) {
  const right =
    state === "gap" ? (
      <span className="font-medium text-amber-deep">nobody yet</span>
    ) : state === "idea" ? (
      <span className="stencil text-faint">Idea</span>
    ) : (
      <span className="text-muted">{who}</span>
    );
  return (
    <li className="flex items-start gap-3 py-1.5">
      <span className="mt-[3px] flex">
        <DishMark state={state} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2 text-[16px] leading-snug">
          <span
            className={`min-w-0 ${
              state === "idea" ? "text-muted" : "font-medium text-ink"
            }`}
          >
            {name}
          </span>
          <span
            aria-hidden="true"
            className="min-w-4 flex-1 translate-y-[-4px] border-b border-dotted border-hairline-strong"
          />
          <span className="flex-none text-[15px]">{right}</span>
        </span>
        {note && (
          <span className="mt-0.5 block text-[13.5px] text-faint">{note}</span>
        )}
      </span>
    </li>
  );
}

/**
 * The balance view: one bar per course, portions promised against who's
 * coming. `tone="board"` is the dark band's version — linen on plum, because
 * damson on plum would vanish. Overfull bars stop at full width and say so
 * in the number, the way the app's `DinnerBalance` does.
 */
export function BalanceBars({
  coming,
  rows,
  tone = "card",
  unit,
}: {
  coming: number;
  rows: { label: string; covered: number; gap?: string }[];
  tone?: "card" | "board";
  unit: string;
}) {
  const board = tone === "board";
  return (
    <div>
      <p className={`stencil ${board ? "text-quiet-board" : "text-faint"}`}>
        {coming} coming
      </p>
      <ul className="mt-4 flex flex-col gap-4">
        {rows.map((row) => {
          const width = Math.min(100, Math.round((row.covered / coming) * 100));
          const short = row.covered < coming;
          return (
            <li key={row.label}>
              <div className="flex items-baseline justify-between gap-3">
                <span
                  className={`font-display text-[19px] font-medium ${
                    board ? "text-paper" : "text-ink"
                  }`}
                >
                  {row.label}
                </span>
                <span
                  className={`text-[15px] tabular-nums ${
                    board ? "text-quiet-board" : "text-muted"
                  }`}
                >
                  {row.covered} of {coming} {unit}
                </span>
              </div>
              <div
                aria-hidden="true"
                className={`mt-1.5 h-2 ${board ? "bg-rule-board" : "bg-hairline"}`}
              >
                <div
                  className={`h-full ${
                    board
                      ? short
                        ? "bg-amber-line"
                        : "bg-paper"
                      : short
                        ? "bg-amber"
                        : "bg-pine"
                  }`}
                  style={{ width: `${width}%` }}
                />
              </div>
              {row.gap && (
                <p
                  className={`mt-1.5 text-[14px] ${
                    board ? "text-amber-line" : "text-amber-deep"
                  }`}
                >
                  {row.gap}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A small coloured initial, the same idiom as the real `Avatar`. */
export function GuestInitial({
  colour,
  children,
}: {
  colour: string;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 flex-none items-center justify-center rounded-full text-[12px] font-bold text-white"
      style={{ backgroundColor: colour }}
    >
      {children}
    </span>
  );
}

/** Invented names only, each a distinct colour from the app's avatar set. */
export const DINNER_CAST = {
  nadia: "#6e2f50",
  tom: "#3f6b5a",
  ana: "#7a5226",
  sam: "#4d5b7a",
  luis: "#6a4c6e",
} as const;

/**
 * What a guest sees after opening the texted link: the reply form that needs
 * no account, then what's still open. Drawn, not wired — the real page is
 * `/join/[token]` and this mirrors its fields and words.
 */
export function GuestScreen({ when }: { when: string }) {
  const pill =
    "flex min-h-11 items-center justify-center rounded-full text-[15px]";
  return (
    <figure className="mx-auto w-full max-w-[380px] border border-hairline-strong bg-surface">
      <div className="px-5 pb-6 pt-5">
        <p className="stencil text-faint">{when}</p>
        <p className="mt-2 font-display text-[24px] font-semibold leading-tight text-ink">
          Friendsgiving at ours
        </p>

        <p className="stencil mt-5 text-pine">Coming? No account needed</p>
        <div aria-hidden="true">
          <p className="mt-3 text-[13px] text-muted">Your name</p>
          <div className="mt-1 rounded-lg border border-hairline-strong px-3 py-2 text-[16px] text-ink">
            Jordan
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <span className={`${pill} bg-pine font-semibold text-white`}>
              We’re in
            </span>
            <span className={`${pill} border border-hairline-strong font-medium text-ink`}>
              Probably
            </span>
          </div>
          <div className="mt-3 flex gap-2 text-[14px]">
            <span className="rounded-full border border-hairline px-3 py-1 text-muted">
              +1 adult
            </span>
            <span className="rounded-full border border-hairline px-3 py-1 text-muted">
              Vegetarian
            </span>
          </div>
          <span className={`${pill} mt-4 bg-pine font-semibold text-white`}>
            Save my answer
          </span>
        </div>

        <div className="mt-6 border-t border-hairline pt-4">
          <p className="stencil text-faint">Still open</p>
          <ul className="mt-1">
            <Dish name="Stuffing" state="gap" />
            <Dish name="Ice" state="gap" />
          </ul>
          <p className="mt-2 text-[13.5px] text-muted">
            Taking one on asks for a quick sign-in.
          </p>
        </div>
      </div>
    </figure>
  );
}
