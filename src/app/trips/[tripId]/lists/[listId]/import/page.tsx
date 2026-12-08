import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import { canWriteList } from "@/lib/lists";
import { ArrowLeftIcon, XIcon } from "@/components/icons";
import { importItemsAction } from "../actions";

/**
 * Paste a list in. The realistic arrival path is a spreadsheet selection —
 * years of someone's packing list, already categorised — and retyping it one
 * item at a time is the thing that stops people ever starting.
 */
export default async function ImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string; listId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { tripId, listId } = await params;
  const { error } = await searchParams;
  const { trip, lists, members, currentMember } = await getTripBundle(tripId);
  if (!trip) notFound();

  const list = lists.find((l) => l.id === listId);
  if (!list) notFound();

  const base = `/trips/${tripId}/lists/${listId}`;
  if (!canWriteList(list, currentMember, members)) redirect(base);

  // A rejected paste is echoed back via a short-lived cookie (see
  // stashPastedForRetry in ../actions.ts) rather than a ?error= query param —
  // a spreadsheet paste can run to hundreds of lines, too long to round-trip
  // safely through a URL, and too long even for the cookie itself past a
  // point, hence the truncation note below.
  const jar = await cookies();
  const pasted = error ? (jar.get("import_pasted")?.value ?? "") : "";
  const pastedTruncated = error && jar.get("import_pasted_truncated")?.value === "1";

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-2xl px-5 pb-24 pt-6 sm:px-6 sm:pt-10"
    >
      <Link
        href={base}
        className="stencil inline-flex items-center gap-1 text-faint transition-colors hover:text-ink"
      >
        <ArrowLeftIcon className="h-4 w-4" /> {list.name}
      </Link>

      <h1 className="mt-2 text-[26px] font-bold leading-tight text-ink">
        Paste a list
      </h1>
      <p className="mt-1 text-[13.5px] leading-relaxed text-muted">
        One item per line. Copy straight from a spreadsheet and the columns
        come with it — no need to tidy anything up first.
      </p>

      {error && (
        <p className="mt-5 rounded-lg bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
          {pastedTruncated &&
            " — your paste was too long to fully restore here; the rest needs re-adding."}
        </p>
      )}

      <form action={importItemsAction} className="mt-6 flex flex-col gap-4">
        <input type="hidden" name="trip_id" value={tripId} />
        <input type="hidden" name="list_id" value={listId} />

        <textarea
          name="pasted"
          required
          rows={12}
          autoFocus
          defaultValue={pasted}
          placeholder={"Tent\nCamping chairs\nFirst aid kit\n\n…or paste spreadsheet columns:\nCamping\tTent\tYes\nKids\tNappies\tBuy"}
          className="w-full rounded-lg border border-hairline-strong bg-surface px-3.5 py-3 font-mono text-[13px] leading-relaxed placeholder:text-faint focus:border-pine focus:outline-none"
        />

        <div className="rounded-xl border border-hairline bg-surface/60 p-4">
          <p className="stencil text-faint">What it understands</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-[13px] text-muted">
            <li>
              <b className="font-semibold text-ink">One column</b> — every line
              is an item name.
            </li>
            <li>
              <b className="font-semibold text-ink">Two or more</b> — category,
              then item, then a status, then notes. That&apos;s the order a
              spreadsheet paste already arrives in.
            </li>
            <li>
              <b className="font-semibold text-ink">Status words</b> — Yes /
              Packed, No / Needed, Buy, Not needed / Skip, and{" "}
              <b className="font-semibold text-ink">Tomorrow</b>, which becomes
              a can&apos;t-pack-till-you-leave flag.
            </li>
            <li>
              Commas stay put — &ldquo;Toys, ball, teddy&rdquo; is one item, not
              three.
            </li>
            <li>A header row is spotted and dropped. Blank lines are ignored.</li>
          </ul>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="rounded-full bg-pine px-5 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
          >
            Add to {list.name}
          </button>
          <Link
            href={base}
            aria-label="Cancel"
            title="Cancel"
            className="rounded-lg p-2 text-muted transition-colors hover:text-ink"
          >
            <XIcon className="h-4 w-4" />
          </Link>
        </div>
      </form>
    </main>
  );
}
