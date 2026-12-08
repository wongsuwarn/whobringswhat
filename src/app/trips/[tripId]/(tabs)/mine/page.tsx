import Link from "next/link";
import { notFound } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import { canWriteList } from "@/lib/lists";
import { isSingleDay, tripPhase } from "@/lib/dates";
import { MineRow } from "@/components/MineRow";
import { ChargeableRow } from "@/components/ChargeableRow";
import {
  MinePlateSummary,
  MineLastMinuteHeading,
  MineChargeBanner,
} from "@/components/MinePlateSummary";
import { LockIcon } from "@/components/icons";

/**
 * The screen you hold in one hand while the other packs the bag: everything
 * on YOUR plate across every list, charge pile first on the night before.
 * Big targets, tick-in-place, no editing chrome — editing lives on the list.
 *
 * The member switcher (a plain GET form, works with no JavaScript) lets
 * anyone check anyone's plate — every list here is one they can already see.
 */
export default async function MinePage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ member?: string }>;
}) {
  const { tripId } = await params;
  const { member: memberParam } = await searchParams;
  const { trip, lists, members, subgroups, currentMember, isGroupTrip, vocab: v } =
    await getTripBundle(tripId);
  if (!trip) notFound();

  const viewing =
    members.find((m) => m.id === memberParam) ?? currentMember ?? members[0];
  if (!viewing) notFound();
  const isSelf = viewing.id === currentMember?.id;

  const returnTo = `/trips/${tripId}/mine${isSelf ? "" : `?member=${viewing.id}`}`;

  // On a group trip this screen is "what's on my plate" — the things you
  // claimed or were handed. Solo, nobody claims anything (there's no one to
  // claim it from), so your plate is simply the whole trip.
  const withMine = lists
    .map((list) => ({
      list,
      items: list.items.filter(
        (i) =>
          i.status !== "not_needed" &&
          (!isGroupTrip ||
            i.claims.some((c) => c.trip_member_id === viewing.id)),
      ),
    }))
    .filter((entry) => entry.items.length > 0);

  const allMine = withMine.flatMap((e) => e.items);

  // The plug-in pile: this person's chargeables, flat ones first.
  const chargeables = allMine
    .filter((i) => i.charge_state !== null)
    .sort((a) => (a.charge_state === "needs_charge" ? -1 : 1));

  // The things that physically can't go in the bag until you're walking out:
  // ice packs, the toothbrush, the shoes on your feet. Same night-before
  // moment as the charge pile, so it sits right beside it.
  // Single-day gatherings have no night before and no pack-a-bag-over-days —
  // the departure-morning framing collapses. Keyed on the date shape, not on
  // trip-vs-event: a day hike collapses just the same.
  const singleDay = isSingleDay(trip);
  const isDinner = trip.is_dinner === true;

  const lastMinute = allMine.filter((i) => i.pack_last && i.status !== "packed");

  const phase = tripPhase(trip.start_date, trip.end_date);

  return (
    <div className="[&>*:first-child]:mt-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          {/* `MinePlateSummary` recomputes off the trip store's live lists
              rather than this render's static `allMine`/`withMine` snapshot,
              so ticking a checkbox updates this summary in the same
              interaction instead of waiting for a reload. */}
          <MinePlateSummary
            viewingId={viewing.id}
            isGroupTrip={isGroupTrip}
            isSelf={isSelf}
            viewingName={viewing.display_name}
            packVerb={v.packVerb}
            packedAdj={v.packedAdj}
            serverLists={lists}
            isDinner={isDinner}
          />
        </p>
        {members.length > 1 && (
          <form method="get" className="flex items-center gap-1.5">
            <select
              name="member"
              defaultValue={viewing.id}
              aria-label={isDinner ? "Whose dishes" : "Whose plate"}
              className="rounded-lg border border-hairline-strong bg-surface px-2.5 py-1.5 text-[12.5px] text-muted focus:border-pine focus:outline-none"
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === currentMember?.id
                    ? `${m.display_name} (you)`
                    : m.display_name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="text-[12.5px] font-medium text-muted transition-colors hover:text-pine"
            >
              View
            </button>
          </form>
        )}
      </div>

      {/* Plug in tonight. Only ever this person's items — you can't charge a
          torch in somebody else's house. */}
      {chargeables.length > 0 && (
        <section className="mt-8">
          <MineChargeBanner
            viewingId={viewing.id}
            isGroupTrip={isGroupTrip}
            singleDay={singleDay}
            showBanner={isSelf && phase !== "past"}
            serverLists={lists}
          />
          {/* Kit List: the item field, same "ruled, still-white" material as
              GroupSections on the full list page — a heavy rule on top, a
              hairline closing it, no side border and no radius. Rows
              themselves (`ChargeableRow`) are untouched functional
              notation. */}
          <div className="border-t-2 border-b border-t-ink border-b-hairline-strong bg-surface">
            {chargeables.map((item) => {
              const list = withMine.find((e) =>
                e.items.some((i) => i.id === item.id),
              )?.list;
              const canAct =
                isSelf && list ? canWriteList(list, currentMember, members) : false;
              return (
                <ChargeableRow
                  key={item.id}
                  item={item}
                  listName={list?.name}
                  canAct={canAct}
                  self={canAct ? currentMember : null}
                  returnTo={returnTo}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* Grab on the way out — the departure-morning pile. */}
      {lastMinute.length > 0 && (
        <section className="mt-8">
          <p className="mb-2 flex items-center gap-2 bg-amber-soft px-3.5 py-2.5 text-[13.5px] font-semibold text-amber-deep">
            <span aria-hidden="true">🎒</span>
            <MineLastMinuteHeading
              viewingId={viewing.id}
              isGroupTrip={isGroupTrip}
              isSelf={isSelf}
              singleDay={singleDay}
              serverLists={lists}
            />
          </p>
          <ul className="border-t-2 border-b border-t-ink border-b-hairline-strong bg-surface">
            {lastMinute.map((item) => {
              const list = withMine.find((e) =>
                e.items.some((i) => i.id === item.id),
              )?.list;
              const canTick =
                isSelf && list ? canWriteList(list, currentMember, members) : false;
              return (
                <MineRow
                  key={item.id}
                  item={item}
                  viewingId={viewing.id}
                  canTick={canTick}
                  self={canTick ? currentMember : null}
                  returnTo={returnTo}
                  isGroupTrip={isGroupTrip}
                  packedAdj={v.packedAdj}
                />
              );
            })}
          </ul>
        </section>
      )}

      {withMine.length === 0 && (
        <p className="mt-8 text-[14px] text-muted">
          {isDinner
            ? isSelf
              ? "Say you'll bring something from the menu and it'll show up here."
              : `${viewing.display_name} hasn't said what they're bringing yet.`
            : !isGroupTrip
            ? "Add something to a list and it'll collect here."
            : isSelf
              ? "Claim something from any list — or get handed it — and it'll collect here."
              : `Nothing assigned to ${viewing.display_name} yet.`}
        </p>
      )}

      {withMine.map(({ list, items }) => {
        const owner = subgroups.find((s) => s.id === list.subgroup_id);
        const canTick = isSelf && canWriteList(list, currentMember, members);
        return (
          <section key={list.id} className="mt-8">
            {/* This header keeps its own list-name Link — `SectionHeader`'s
                title is a plain string, and the link plus household suffix
                here don't fit that shape — but the caption + hairline
                treatment is otherwise identical to every other section on
                the app. */}
            <div className="flex items-center gap-2">
              <h2 className="stencil flex items-center gap-1.5 text-faint">
                {/* A personal list's own things sit here alongside everyone
                    else's — the padlock is what says which is which. */}
                {list.owner_member_id && (
                  <LockIcon className="h-[13px] w-[13px]" />
                )}
                <Link
                  href={`/trips/${tripId}/lists/${list.id}`}
                  className="transition-colors hover:text-pine"
                >
                  {list.name}
                </Link>
                {owner && (
                  <span className="ml-1.5 normal-case">— {owner.name}</span>
                )}
              </h2>
              <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
            </div>
            <ul className="mt-2 border-t-2 border-b border-t-ink border-b-hairline-strong bg-surface">
              {items.map((item) => (
                <MineRow
                  key={item.id}
                  item={item}
                  viewingId={viewing.id}
                  canTick={canTick}
                  self={canTick ? currentMember : null}
                  returnTo={returnTo}
                  isGroupTrip={isGroupTrip}
                  packedAdj={v.packedAdj}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
