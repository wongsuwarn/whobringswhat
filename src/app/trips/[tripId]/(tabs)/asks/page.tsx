import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import { markThreadRead } from "@/lib/data/messages";
import { threadFor } from "@/lib/messages";
import { tripPhase } from "@/lib/dates";
import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/SubmitButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MessageThread, TalkChip, TalkIcon } from "@/components/MessageThread";
import { SectionHeader } from "@/components/SectionHeader";
import { ShareDigestSection } from "@/components/ShareDigestSection";
import type { AskWithPeople } from "@/types/models";
import {
  postAskAction,
  closeAskAction,
  resolveAskAction,
  convertAskToItemAction,
} from "./actions";

/**
 * The group asks board: "anyone got a spare sleeping bag?" and "we've got a
 * spare gazebo" — the sofa conversation that happens before a trip and never
 * makes it into the plan. Group-only (a solo trip has no one to ask), and
 * every ask is a structured, resolvable object rather than a message, which is
 * what keeps it a packing surface and not a chat.
 *
 * Resolving a *thing* drops a real, claimed item onto a whole-group list — a
 * want becomes a commitment on someone's bag. *Capacity* (car/tent/lift)
 * can't become an item, so it just resolves to "sorted".
 */

// Section air (Kit List composition, same tiers as `(tabs)/page.tsx`'s own
// `AIR`): peer want/spare/sorted sections stay even; the post-an-ask panel
// and the footer digest are their own movements.
const AIR = {
  section: "mt-8",
  movement: "mt-10",
} as const;

const PINE_BTN =
  "rounded-lg bg-pine px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-pine-deep";
const OUTLINE_BTN =
  "rounded-lg border border-hairline-strong px-3.5 py-2 text-[13px] font-medium text-muted transition-colors hover:border-pine hover:text-pine";
const QUIET_BTN =
  "text-[12.5px] text-faint transition-colors hover:text-danger";

export default async function AsksPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ ask?: string; confirm?: string }>;
}) {
  const { tripId } = await params;
  const { ask: highlightedAskId, confirm } = await searchParams;
  const {
    supabase,
    trip,
    lists,
    subgroups,
    asks,
    threads,
    currentMember,
    members,
    isGroupTrip,
  } = await getTripBundle(tripId);
  if (!trip) notFound();
  // Asking the wider group is coordination vocabulary with no meaning solo.
  if (!isGroupTrip) redirect(`/trips/${tripId}`);
  const isDinner = trip.is_dinner === true;

  // Naming an ask in the URL is what opens its thread, and opening is what
  // marks it read — never a bare visit to the board. See the list detail page
  // for why a write during render is the right call here.
  if (highlightedAskId) {
    try {
      await markThreadRead(supabase, tripId, highlightedAskId);
    } catch {
      // A badge that stays lit beats a broken board.
    }
  }

  // Resolving a thing writes a claim on someone's behalf, which can_write_list
  // only allows on a whole-group list — so that's the only safe target. Prefer
  // the Packing list; create_trip always seeds one.
  const groupLists = lists.filter(
    (l) => l.subgroup_id === null && l.owner_member_id === null,
  );
  const defaultListId =
    groupLists.find((l) => l.kind === "packing")?.id ?? groupLists[0]?.id ?? "";

  const subgroupName = new Map(subgroups.map((s) => [s.id, s.name]));
  const posterLabel = (a: AskWithPeople) => {
    const you = a.posted_by === currentMember?.id;
    const name = you ? "You" : a.poster.display_name;
    const house = a.poster.subgroup_id
      ? subgroupName.get(a.poster.subgroup_id)
      : null;
    return house ? `${name} · ${house}` : name;
  };

  const open = asks.filter((a) => a.status === "open");
  const wants = open.filter((a) => a.direction === "want");
  const spares = open.filter((a) => a.direction === "spare");
  const sorted = asks.filter((a) => a.status === "sorted");

  const returnTo = `/trips/${tripId}/asks`;

  const householdName = (subgroupId: string | null) =>
    subgroupId ? (subgroupName.get(subgroupId) ?? null) : null;

  function AskCard({ ask }: { ask: AskWithPeople }) {
    const mine = ask.posted_by === currentMember?.id;
    const isSpare = ask.direction === "spare";
    const isThing = ask.kind === "thing";
    const qty = ask.quantity && ask.quantity > 1 ? ask.quantity : null;
    const thread = threadFor(threads, ask.id);
    // One ask's thread at a time: the board stays a board, and only the one
    // you actually opened gets marked read.
    const open = highlightedAskId === ask.id;

    return (
      <div
        id={`ask-${ask.id}`}
        className={`flex flex-col gap-2.5 rounded-xl border bg-surface px-4 py-3.5 ${
          isSpare ? "border-dashed border-hairline-strong" : "border-hairline"
        } ${
          highlightedAskId === ask.id ? "ring-2 ring-pine ring-offset-2" : ""
        }`}
      >
        <div className="flex items-start gap-3">
          <Avatar
            memberId={ask.poster.id}
            name={ask.poster.display_name}
            color={ask.poster.avatar_color}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-semibold text-ink">
              {ask.title}
              {qty && <span className="text-muted"> ×{qty}</span>}
            </p>
            <p className="text-[12.5px] text-muted">
              {posterLabel(ask)}
              {!isThing && (
                <span className="text-faint"> · a lift / space, not a thing</span>
              )}
            </p>
            {ask.note && (
              <p className="mt-1 text-[13px] text-muted">{ask.note}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* want, someone else's → I can fill it */}
          {!isSpare && !mine && (
            <form action={resolveAskAction} className="flex">
              <input type="hidden" name="trip_id" value={tripId} />
              <input type="hidden" name="ask_id" value={ask.id} />
              {isThing && (
                <input type="hidden" name="list_id" value={defaultListId} />
              )}
              <SubmitButton className={PINE_BTN}>
                {isThing ? "I've got one" : "I've got room"}
              </SubmitButton>
            </form>
          )}

          {/* want, mine → dead end: add it to bring, or drop it */}
          {!isSpare && mine && isThing && (
            <form action={convertAskToItemAction} className="flex">
              <input type="hidden" name="trip_id" value={tripId} />
              <input type="hidden" name="ask_id" value={ask.id} />
              <input type="hidden" name="list_id" value={defaultListId} />
              <input type="hidden" name="title" value={ask.title} />
              <input
                type="hidden"
                name="quantity"
                value={ask.quantity ?? 1}
              />
              <SubmitButton className={OUTLINE_BTN}>
                Nobody&apos;s got one — add it to bring
              </SubmitButton>
            </form>
          )}

          {/* spare, someone else's → take them up on it */}
          {isSpare && !mine && (
            <form action={resolveAskAction} className="flex">
              <input type="hidden" name="trip_id" value={tripId} />
              <input type="hidden" name="ask_id" value={ask.id} />
              {isThing && (
                <input type="hidden" name="list_id" value={defaultListId} />
              )}
              <SubmitButton className={PINE_BTN}>Yes please</SubmitButton>
            </form>
          )}

          {/* mine → close it */}
          {mine && (
            <Link
              href={`${returnTo}?confirm=${ask.id}#ask-${ask.id}`}
              className={QUIET_BTN}
            >
              {isSpare ? "Withdraw" : "No longer needed"}
            </Link>
          )}

          {/* Not every ask can be answered with a button. "What time are you
              leaving?" has to be a sentence, and until now there was nowhere
              to put one. prefetch={false} — a hover must not mark it read. */}
          {!open && (
            <Link
              href={`${returnTo}?ask=${ask.id}#ask-${ask.id}`}
              prefetch={false}
              className="ml-auto inline-flex items-center gap-1.5 text-[12.5px] font-medium text-muted transition-colors hover:text-pine"
            >
              {thread.messages.length > 0 ? (
                <TalkChip thread={thread} />
              ) : (
                <>
                  {/* Same glyph the chip uses once there are replies, so this
                      reads as the control that becomes that chip — and as an
                      action rather than a stray label. */}
                  <TalkIcon className="h-3.5 w-3.5" />
                  Ask about it
                </>
              )}
            </Link>
          )}
        </div>

        {open && (
          <div className="border-t border-hairline pt-3">
            <MessageThread
              thread={thread}
              tripId={tripId}
              currentMemberId={currentMember?.id ?? null}
              returnTo={`${returnTo}?ask=${ask.id}#ask-${ask.id}`}
              anchor={{ askId: ask.id }}
              householdName={householdName}
              placeholder="Say something…"
              emptyLine="Need a detail before you can answer this? Ask here."
            />
          </div>
        )}
      </div>
    );
  }

  const ended = tripPhase(trip.start_date, trip.end_date, trip.date_precision) === "past";

  const confirmingAsk = open.find((a) => a.id === confirm) ?? null;
  const closeAskConsequences = confirmingAsk
    ? `It won't show as open or sorted — it just disappears from the board, with no way to bring it back.`
    : "";

  return (
    <div className="[&>*:first-child]:mt-0">
      <p className="text-[13px] text-muted">
        {isDinner
          ? "Before you buy it — ask the group. Someone often has a spare roasting tin, extra chairs, or room in the car."
          : "Before you buy or pack it — ask the group. Someone often has a spare, or room in the car."}
      </p>

      {open.length === 0 && (
        <p className="mt-3 text-[14px] text-muted">
          Nothing going right now. Missing something, or got a spare? Post it
          below and the group will see it.
        </p>
      )}

      {wants.length > 0 && (
        <section className={AIR.section}>
          <SectionHeader title="Anyone got…?" />
          <div className="mt-2 flex flex-col gap-2.5">
            {wants.map((a) => (
              <AskCard key={a.id} ask={a} />
            ))}
          </div>
        </section>
      )}

      {spares.length > 0 && (
        <section className={AIR.section}>
          <SectionHeader title="Spare going" />
          <div className="mt-2 flex flex-col gap-2.5">
            {spares.map((a) => (
              <AskCard key={a.id} ask={a} />
            ))}
          </div>
        </section>
      )}

      {sorted.length > 0 && (
        <section className={AIR.section}>
          <SectionHeader title="Sorted" />
          <div className="-mx-3 mt-2 border-b border-hairline">
            {sorted.map((a) => (
              <p
                key={a.id}
                id={`ask-${a.id}`}
                className={`border-b border-hairline px-3 py-2 text-[13px] text-muted last:border-0 ${
                  highlightedAskId === a.id ? "bg-pine-soft/40" : ""
                }`}
              >
                <span className="font-medium text-ink">{a.title}</span>
                {" — "}
                {a.resolved_item_id ? "on a list, " : ""}
                sorted by {a.resolver?.display_name ?? "someone"}
              </p>
            ))}
          </div>
        </section>
      )}

      <section className={AIR.movement}>
        <SectionHeader title="Ask the group" />
        <form
          action={postAskAction}
          className="mt-3 flex flex-col gap-2.5"
        >
        <input type="hidden" name="trip_id" value={tripId} />
        <input type="hidden" name="return_to" value={returnTo} />
        <div className="flex flex-wrap gap-2">
          <select
            name="direction"
            defaultValue="want"
            aria-label="Want or spare"
            className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
          >
            <option value="want">I&apos;m after…</option>
            <option value="spare">I&apos;ve got a spare…</option>
          </select>
          <select
            name="kind"
            defaultValue="thing"
            aria-label="A thing or space"
            className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
          >
            <option value="thing">A thing</option>
            <option value="capacity">Space / a lift</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            name="title"
            required
            placeholder={isDinner ? "e.g. roasting tin, folding chairs" : "e.g. gazebo, room in the car"}
            className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
          />
          <input
            type="number"
            name="quantity"
            min={1}
            placeholder="Qty"
            aria-label="How many (for a spare of several)"
            className="w-20 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted placeholder:text-faint focus:border-pine focus:outline-none"
          />
        </div>
        <input
          name="note"
          placeholder="Anything else? (optional)"
          className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
        />
        <SubmitButton className={`self-start ${PINE_BTN}`}>Post</SubmitButton>
        </form>
      </section>

      <div className={AIR.movement}>
        <ShareDigestSection
          tripName={trip.name}
          shareToken={trip.share_token}
          serverLists={lists}
          openAsks={open}
          ended={ended}
          members={members}
        />
      </div>

      {confirmingAsk && (
        <ConfirmDialog
          title={
            confirmingAsk.direction === "spare"
              ? `Withdraw “${confirmingAsk.title}”?`
              : `Mark “${confirmingAsk.title}” as no longer needed?`
          }
          consequences={closeAskConsequences}
          confirmLabel={
            confirmingAsk.direction === "spare" ? "Withdraw" : "No longer needed"
          }
          cancelHref={`${returnTo}?ask=${confirmingAsk.id}#ask-${confirmingAsk.id}`}
          action={closeAskAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="ask_id" value={confirmingAsk.id} />
        </ConfirmDialog>
      )}
    </div>
  );
}
