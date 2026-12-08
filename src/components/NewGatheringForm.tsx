"use client";

import { useState, type MouseEvent } from "react";
import Link from "next/link";
import { TripWhenFields } from "@/components/TripWhenFields";
import { EventWhenFields } from "@/components/EventWhenFields";
import { ArrowLeftIcon } from "@/components/icons";
import { vocab } from "@/lib/vocab";
import type { TripKind } from "@/types/models";

/**
 * The trip/event chooser on the create form.
 *
 * The tabs toggle the kind in place (a plain state change — no navigation, no
 * history mutation), which keeps a half-filled form from being thrown away on
 * a switch: the shared fields stay mounted, and each "when" block stays in the
 * DOM with the inactive one wrapped in a disabled fieldset — disabled controls
 * keep their typed values but don't submit, so there's no field collision and
 * nothing to lose switching back.
 *
 * Each tab is a real `<a href="/trips/new?kind=…">` whose click is
 * intercepted, the same shape SheetLink/ItemTitleEditor use elsewhere: with
 * JavaScript the navigation is prevented and only the state changes (so
 * nothing typed is lost), and without it the link is the whole no-JS path to
 * the other kind. That fallback used to be the dashboard's own separate
 * "New event" button; consolidating those into one "New" made this the only
 * door, so it has to open without JavaScript (AGENTS.md, the no-JS
 * architectural invariant).
 *
 * The server action is passed in from the server page rather than imported —
 * importing a "use server" module into a client component doesn't hydrate
 * cleanly in this build (EnhancedForm takes its action the same way).
 */
export function NewGatheringForm({
  initialKind,
  error,
  action,
  defaultDisplayName = "",
}: {
  initialKind: TripKind;
  error?: string;
  action: (formData: FormData) => Promise<void>;
  defaultDisplayName?: string;
}) {
  const [kind, setKind] = useState<TripKind>(initialKind);
  const isEvent = kind === "event";
  const v = vocab(kind);

  const field =
    "rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] placeholder:text-faint focus:border-pine focus:outline-none";
  const tabBase =
    "border-y px-3 py-2 text-center text-[13px] font-medium transition-colors";
  const tabOn = "border-pine bg-pine text-white";
  const tabOff = "border-hairline-strong bg-surface text-muted hover:text-pine";

  // Hydrated, this is a pure in-place state toggle — the href is deliberately
  // never followed. Navigating (or nudging the URL, which the App Router hooks
  // into) re-renders the page and throws away everything typed so far; the
  // whole point here is that switching kind keeps a half-filled form intact.
  // The href exists for the one case that has nothing to lose: no JavaScript,
  // where the form hasn't been filled in by a client toggle either.
  const selectKind = (next: TripKind) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    setKind(next);
  };

  return (
    <>
      {/* Back link lives here (not the server page) so it tracks the live kind
          the toggle sets, staying in step with the H1 below. */}
      <Link
        href="/"
        className="stencil inline-flex items-center gap-1 text-faint transition-colors hover:text-ink"
      >
        <ArrowLeftIcon className="h-4 w-4" /> Your {v.nounPlural}
      </Link>

      <h1 className="mt-2 text-[28px] font-bold text-ink">
        {v.newCta}
      </h1>

      {/* The real first decision comes first — before any prose. Plain `<a>`,
          not next/link: Link would prefetch and attach its own click handler
          for a navigation this deliberately never makes — the href is the
          no-JS fallback only, so the rule's client-routing benefit is exactly
          what isn't wanted here. */}
      <div className="mt-4 grid grid-cols-2 gap-0">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/trips/new"
          aria-current={isEvent ? undefined : "true"}
          onClick={selectKind("trip")}
          className={`${tabBase} rounded-l-xl border-l ${isEvent ? tabOff : tabOn}`}
        >
          A trip
        </a>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/trips/new?kind=event"
          aria-current={isEvent ? "true" : undefined}
          onClick={selectKind("event")}
          className={`${tabBase} rounded-r-xl border-x ${isEvent ? tabOn : tabOff}`}
        >
          An event
        </a>
      </div>
      <p className="mt-2 text-[13px] text-muted">
        {isEvent
          ? "A day everyone comes to. Starts as a plain checklist and grows into something the whole group shares."
          : "One you go away on, a night or more. Starts as a plain checklist and grows into something the whole group shares."}
      </p>
      <p className="mt-2 text-[13px] text-muted">
        <Link href="/dinners/new" className="text-pine underline underline-offset-2">
          Planning a dinner instead?
        </Link>
      </p>

      {error && (
        <p className="mt-6 rounded-lg bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      <form action={action} className="mt-8 flex flex-col gap-5">
        <input type="hidden" name="kind" value={kind} />

        <p className="text-[13px] text-muted">
          Add what you know — the name comes from the rest.
        </p>

        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">Type</span>
          <input
            name="type"
            placeholder={
              isEvent
                ? "picnic, barbecue, birthday…"
                : "camping, road trip, festival…"
            }
            className={field}
          />
        </label>

        {/* Both blocks stay mounted; the inactive one is disabled (its inputs
            keep their values but don't submit) and hidden. */}
        <fieldset disabled={isEvent} className={isEvent ? "hidden" : ""}>
          <TripWhenFields idPrefix="new-trip" />
        </fieldset>
        <fieldset disabled={!isEvent} className={isEvent ? "" : "hidden"}>
          <EventWhenFields idPrefix="new-event" />
        </fieldset>

        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">
            Where <span className="normal-case">— can be vague</span>
          </span>
          <input
            name="location"
            placeholder={
              isEvent
                ? "Primrose Hill — or “someone’s garden”"
                : "the Lake District — or “somewhere in the Peaks”"
            }
            className={field}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">
            Postcode <span className="normal-case">— optional, for directions</span>
          </span>
          <input
            name="postcode"
            autoComplete="postal-code"
            autoCapitalize="characters"
            placeholder={isEvent ? "SW11 4NJ" : "LA22 9PZ"}
            className={field}
          />
        </label>

        {/* Kept directly under the three naming ingredients (type/when/where)
            so "name it from the above" is literally true. */}
        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">Call it</span>
          <input
            name="name"
            placeholder="Leave blank and we&apos;ll name it from the above"
            className={field}
          />
          <span className="text-[12.5px] text-muted">
            {isEvent
              ? "e.g. “Sunday picnic”. Give it a proper name whenever it earns one — “Mabel’s 5th”."
              : "e.g. “Lake District camping 2027”. Give it a proper name whenever it earns one — “Aaron’s stag do”."}
          </span>
        </label>

        {/* Your name is about the person, not the do — fenced off at the end,
            prefilled from the account so returning users aren't asked cold. */}
        <label className="flex flex-col gap-1.5 border-t border-hairline pt-5">
          <span className="stencil text-faint">
            Your name <span className="normal-case">— shown to others</span>
          </span>
          <input
            name="display_name"
            defaultValue={defaultDisplayName}
            placeholder="Simon"
            className={field}
          />
        </label>

        <button
          type="submit"
          className="mt-2 rounded-full bg-pine px-4 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
        >
          Create {v.noun}
        </button>
      </form>
    </>
  );
}
