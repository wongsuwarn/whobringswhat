"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { renameTripAction } from "@/app/trips/[tripId]/actions";
import { EventIcon, PencilIcon, TripIcon, XIcon } from "@/components/icons";
import { SubmitButton } from "@/components/SubmitButton";
import type { TripKind } from "@/types/models";

const HEADING =
  "mt-2 font-display text-[28px] font-bold leading-tight text-ink sm:text-[32px]";

/**
 * The trip/event title in the shared tab header, with rename on the title
 * itself — the same pencil the solo list screen carries, brought to group
 * trips. It's a client island because this lives in a layout, and layouts
 * don't get `searchParams`, so the solo screen's URL-driven `?rename=1`
 * can't be read here; a small local toggle stands in for it.
 *
 * The pencil is a real link to /edit, so with JavaScript off (or before
 * hydration) it still renames — just on the full edit page instead of in
 * place. With JS the click opens the inline form and the write goes through
 * the same renameTripAction the solo screen uses, landing back on whichever
 * tab you were on. Same name_is_auto rule too: an empty box keeps the name
 * derived and following the details, a typed name takes it over.
 *
 * This pencil is also the header's only entry point to the full editor
 * (dates, location, postcode) — the inline form only renames, so the open
 * form carries an "Edit trip details" link to /edit alongside Save/Cancel.
 * A second, standalone pencil used to sit lower in the header for this; it
 * read as a duplicate control and was folded in here instead.
 */
export function TripTitle({
  tripId,
  name,
  nameIsAuto,
  noun,
  kind,
  canRename,
  linkHome,
}: {
  tripId: string;
  name: string;
  nameIsAuto: boolean;
  noun: string;
  kind: TripKind;
  canRename: boolean;
  /** With no tab bar the heading is the only way back to the list. */
  linkHome: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const pathname = usePathname();

  if (editing) {
    return (
      <form action={renameTripAction} className="mt-2 max-w-md">
        <input type="hidden" name="trip_id" value={tripId} />
        <input type="hidden" name="return_to" value={pathname} />
        <div className="flex flex-wrap items-center gap-2">
          <input
            name="name"
            autoFocus
            defaultValue={nameIsAuto ? "" : name}
            placeholder={nameIsAuto ? name : undefined}
            aria-label={`Name this ${noun}`}
            className="min-w-48 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 font-display text-[20px] font-bold text-ink focus:border-pine focus:outline-none"
          />
          <SubmitButton className="stencil shrink-0 rounded-lg border border-pine bg-pine px-3 py-2 text-white transition-colors">
            Save
          </SubmitButton>
          <button
            type="button"
            onClick={() => setEditing(false)}
            aria-label="Cancel"
            title="Cancel"
            className="shrink-0 rounded-lg p-2 text-faint transition-colors hover:text-ink"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1.5 text-[12.5px] text-muted">
          {nameIsAuto
            ? "Named from its details — type your own to take over."
            : "Clear it to go back to a name from its details."}
          {" · "}
          <Link
            href={`/trips/${tripId}/edit`}
            className="font-medium text-pine underline-offset-2 hover:underline"
          >
            Edit trip details
          </Link>
        </p>
      </form>
    );
  }

  const TypeIcon = kind === "event" ? EventIcon : TripIcon;

  return (
    <h1 className={HEADING}>
      <span
        className="mr-1.5 inline-flex translate-y-[-2px] items-center align-middle text-faint"
        title={kind === "event" ? "Event" : "Trip"}
      >
        <TypeIcon className="h-5 w-5" />
        <span className="sr-only">{kind === "event" ? "Event" : "Trip"}</span>
      </span>
      {linkHome ? (
        <Link href={`/trips/${tripId}`} className="hover:text-pine">
          {name}
        </Link>
      ) : (
        name
      )}
      {canRename && (
        <a
          href={`/trips/${tripId}/edit`}
          onClick={(e) => {
            e.preventDefault();
            setEditing(true);
          }}
          aria-label={`Rename this ${noun}`}
          title="Rename"
          className="ml-[7px] -mr-[3px] -mt-[3px] -mb-[3px] inline-flex translate-y-[-2px] items-center align-middle p-[3px] text-faint transition-colors hover:text-pine"
        >
          <PencilIcon className="h-[18px] w-[18px]" />
        </a>
      )}
    </h1>
  );
}
