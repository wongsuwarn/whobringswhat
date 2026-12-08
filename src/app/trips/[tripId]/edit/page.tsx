import Link from "next/link";
import { notFound } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { TripWhenFields } from "@/components/TripWhenFields";
import { EventWhenFields } from "@/components/EventWhenFields";
import { ArrowLeftIcon, TrashIcon } from "@/components/icons";
import { deleteTripAction, updateTripAction } from "../actions";

export default async function EditTripPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ error?: string; confirm?: string }>;
}) {
  const { tripId } = await params;
  const { error, confirm } = await searchParams;
  const { trip, lists, members, currentMember, vocab: v } =
    await getTripBundle(tripId);
  if (!trip) notFound();
  const isOwner = currentMember?.role === "owner";
  const isEvent = trip.kind === "event";

  const itemCount = lists.reduce((n, l) => n + l.items.length, 0);
  const confirmingDelete = confirm === "delete" && isOwner;

  const deleteConsequences = [
    `${lists.length} list${lists.length === 1 ? "" : "s"} and ${itemCount} item${itemCount === 1 ? "" : "s"} go with it, along with everyone's claims, meals and notes.`,
    members.length > 1
      ? ` It disappears for all ${members.length} people on the ${v.noun}, not just you.`
      : "",
  ].join("");

  const field =
    "rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] placeholder:text-faint focus:border-pine focus:outline-none";
  const kindTab =
    "cursor-pointer border-y border-hairline-strong bg-surface px-3 py-2 text-center text-[13px] font-medium text-muted transition-colors hover:text-pine";

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-lg px-6 py-12"
    >
      <Link
        href={`/trips/${tripId}`}
        className="stencil inline-flex items-center gap-1 text-faint transition-colors hover:text-ink"
      >
        <ArrowLeftIcon className="h-4 w-4" /> {trip.name}
      </Link>

      <div className="mt-2 flex items-start justify-between gap-3">
        <h1 className="text-[26px] font-bold text-ink">
          {v.Noun} details
        </h1>
        {isOwner && (
          <Link
            href={`/trips/${tripId}/edit?confirm=delete`}
            aria-label={`Delete this ${v.noun}`}
            title="Delete"
            className="mt-[3px] -mb-[3px] -ml-[3px] -mr-[3px] inline-flex shrink-0 items-center p-[3px] text-faint transition-colors hover:text-danger"
          >
            <TrashIcon className="h-[18px] w-[18px]" />
          </Link>
        )}
      </div>

      {error && (
        <p className="mt-6 rounded-lg bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      <form action={updateTripAction} className="mt-8 flex flex-col gap-5">
        <input type="hidden" name="trip_id" value={tripId} />

        <fieldset className="grid grid-cols-2 gap-y-1">
          <legend className="stencil mb-1 text-faint">Trip or event?</legend>
          <input
            type="radio"
            id="edit-kind-trip"
            name="kind"
            value="trip"
            defaultChecked={!isEvent}
            className="peer/ktrip sr-only"
          />
          <input
            type="radio"
            id="edit-kind-event"
            name="kind"
            value="event"
            defaultChecked={isEvent}
            className="peer/kevent sr-only"
          />
          <label
            htmlFor="edit-kind-trip"
            className={`${kindTab} rounded-l-xl border-l peer-checked/ktrip:border-pine peer-checked/ktrip:bg-pine peer-checked/ktrip:text-white peer-checked/ktrip:hover:text-white`}
          >
            A trip
          </label>
          <label
            htmlFor="edit-kind-event"
            className={`${kindTab} rounded-r-xl border-x peer-checked/kevent:border-pine peer-checked/kevent:bg-pine peer-checked/kevent:text-white peer-checked/kevent:hover:text-white`}
          >
            An event
          </label>
        </fieldset>

        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">
            Where <span className="normal-case">— optional</span>
          </span>
          <input
            name="location"
            defaultValue={trip.location ?? ""}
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
            defaultValue={trip.postcode ?? ""}
            autoComplete="postal-code"
            autoCapitalize="characters"
            placeholder={isEvent ? "SW11 4NJ" : "LA22 9PZ"}
            className={field}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">
            Type <span className="normal-case">— optional</span>
          </span>
          <input
            name="type"
            defaultValue={trip.type ?? ""}
            placeholder={
              isEvent
                ? "picnic, barbecue, birthday…"
                : "camping, road trip, festival…"
            }
            className={field}
          />
        </label>

        {isEvent ? (
          <EventWhenFields
            idPrefix="edit-event"
            startDate={trip.start_date ?? ""}
            startTime={trip.start_time ?? ""}
          />
        ) : (
          <TripWhenFields
            idPrefix="edit-trip"
            precision={trip.date_precision}
            startDate={trip.start_date ?? ""}
            endDate={trip.end_date ?? ""}
          />
        )}

        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">Called</span>
          {/* While the name is ours the box stays empty with the current name
              as placeholder — otherwise saving after only changing the dates
              would submit the old name as if typed, and the trip would stop
              keeping itself up to date. */}
          <input
            name="name"
            defaultValue={trip.name_is_auto ? "" : trip.name}
            placeholder={trip.name_is_auto ? trip.name : undefined}
            className={field}
          />
          <span className="text-[12.5px] text-muted">
            {trip.name_is_auto
              ? "Named from the details above, and follows them. Type your own to take over."
              : "Clear it to go back to a name built from the details above."}
          </span>
        </label>

        <button
          type="submit"
          className="mt-2 rounded-full bg-pine px-4 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
        >
          Save
        </button>
      </form>

      <div className="mt-10 border-t border-hairline pt-5">
        {/* Anyone on the trip, not just the owner — it's their data too, and
            a download can't hurt anything. Owner-only actions stay below. */}
        <a
          href={`/trips/${tripId}/export`}
          className="text-[13px] text-muted transition-colors hover:text-pine"
        >
          Export this {v.noun} — everything on it, as a file you keep
        </a>
      </div>

      {confirmingDelete && (
        <ConfirmDialog
          title={`Delete “${trip.name}”?`}
          consequences={deleteConsequences}
          confirmLabel={`Delete ${v.noun}`}
          cancelHref={`/trips/${tripId}/edit`}
          action={deleteTripAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
        </ConfirmDialog>
      )}
    </main>
  );
}
