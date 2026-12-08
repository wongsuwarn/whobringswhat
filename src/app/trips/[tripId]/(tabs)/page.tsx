import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import {
  getDinnerRoles,
  getNextTimeNotes,
  getTemplates,
  getTripCategories,
  suggestGearForTrip,
} from "@/lib/data/trips";
import { markThreadRead } from "@/lib/data/messages";
import {
  aggregateThreads,
  threadFor,
  TRIP_THREAD_KEY,
  type Thread,
} from "@/lib/messages";
import { gapsAcrossLists, otherClaimants } from "@/lib/items";
import { computeListViewState } from "@/lib/list-view";
import { listUrl } from "@/lib/list-url";
import {
  firstContributionHref,
  memberHasCommitment,
  shouldShowFirstContributionPrompt,
} from "@/lib/activation";
import { assignableMembersForList, canWriteList } from "@/lib/lists";
import { tripPhase } from "@/lib/dates";
import { confirmedRsvpFits, isDinnerCourse } from "@/lib/dinner";
import { DinnerDetailsForm } from "@/components/DinnerDetailsForm";
import { DinnerRoles } from "@/components/DinnerRoles";
import { DinnerRsvpForm } from "@/components/DinnerRsvpForm";
import { Avatar } from "@/components/Avatar";
import { TripWhenFields } from "@/components/TripWhenFields";
import { EventWhenFields } from "@/components/EventWhenFields";
import { SubmitButton } from "@/components/SubmitButton";
import { ShareDigestSection } from "@/components/ShareDigestSection";
import { MessageThread, TalkChip } from "@/components/MessageThread";
import { InviteLink } from "@/components/InviteLink";
import { GearSuggestionRow } from "@/components/GearSuggestionRow";
import { ItemSheetSlot } from "@/components/ItemSheetSlot";
import { SheetProvider } from "@/components/SheetProvider";
import { GroupViewProvider } from "@/components/GroupViewProvider";
import { SoleListSection } from "@/components/SoleListSection";
import { ListRow } from "@/components/ListRow";
import { OtherHouseholdRow } from "@/components/OtherHouseholdRow";
import { SectionHeader } from "@/components/SectionHeader";
import { FirstContributionPrompt } from "@/components/FirstContributionPrompt";
import type { ListWithItems } from "@/types/models";
import {
  addNextTimeNoteAction,
  cloneTripAction,
  createListAction,
  deleteNextTimeNoteAction,
  setClaimReturnedAction,
  setItemBorrowedReturnedAction,
  setDebriefNoteAction,
  setNextTimeNoteDoneAction,
} from "../actions";

/**
 * Section air, deliberately uneven — AGENTS.md's Brand section calls a tidy
 * `space-y-*` the exact failure the Kit List rebuild fixed, and the design
 * report (§5.5) keeps "uneven air" as this screen's compositional brief.
 * Three steps, applied by role rather than by position, so it reads as
 * authored rather than inconsistent:
 *
 *   tight     a caption and the thing it captions
 *   section   peer sections inside one movement
 *   movement  between movements — what you came for vs. the trip's odds
 *             and ends
 *
 * The one place air stays *even* is inside a group of peers (the footer
 * ledger, a column of list rows): §5.5 is explicit that even rhythm is what
 * makes a list scannable, so unevenness is a rule about movements, never
 * about rows.
 */
const AIR = {
  tight: "mt-3",
  section: "mt-8",
  movement: "mt-12",
} as const;

/**
 * The Lists tab — the trip's workspace, sorted by scope so the permission
 * model is taught by page layout: Everyone → your household → just you →
 * other households (visible, sealed). Sections appear as soon as there's more
 * than one scope in play, which now includes a single personal list on a trip
 * with no households at all. On a solo trip with one list we skip this index
 * entirely and land on the checklist itself.
 *
 * Composition (Kit List slice 5): this page used to be eight stacked
 * bordered panels. It is now one ruled document — every section is a
 * `SectionHeader` caption with its content directly on the paper, the
 * trip's odds and ends are a small ruled ledger at the foot, and nothing
 * here is a box. White is reserved for the one thing that genuinely is a
 * different material: the item rows of an actual list (`SoleListSection`).
 */
export default async function TripListsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{
    error?: string;
    imported?: string;
    gear?: string;
    talk?: string;
    item?: string;
    edit_item?: string;
    group?: string;
    filter?: string;
    category?: string;
    who?: string;
    q?: string;
    select?: string;
    confirm?: string;
    items?: string;
    add_name?: string;
    add_category?: string;
    add_quantity_needed?: string;
    added?: string;
    added_id?: string;
    added_claim_id?: string;
    add_course?: string;
    add_arrival?: string;
    add_contains?: string;
    add_proposal?: string;
  }>;
}) {
  const { tripId } = await params;
  const {
    error,
    imported,
    gear: gearParam,
    talk: talkParam,
    item: openItemId,
    edit_item: editItemId,
    group: groupParam,
    filter: filterParam,
    category: categoryParam,
    who: whoParam,
    q: qParam,
    select: selectParam,
    confirm: confirmParam,
    items: bulkDeleteItemsParam,
    add_name: addNameParam,
    add_category: addCategoryParam,
    add_quantity_needed: addQuantityParam,
    added: addedParam,
    added_id: addedIdParam,
    added_claim_id: addedClaimIdParam,
    add_course: addCourseParam,
    add_arrival: addArrivalParam,
    add_contains: addContainsParam,
    add_proposal: addProposalParam,
  } = await searchParams;
  const {
    supabase,
    trip,
    lists,
    members,
    subgroups,
    asks,
    meals,
    threads,
    currentMember,
    myPersonKey,
    isGroupTrip,
    user,
    vocab: v,
  } = await getTripBundle(tripId);
  if (!trip) notFound();
  const isDinner = trip.is_dinner === true;
  const dinnerRoles = isDinner ? await getDinnerRoles(supabase, tripId) : [];
  const dinnerMembers = members.map((member) => ({
    id: member.id,
    attendance: member.attendance ?? null,
    extraAdults: member.extra_adults ?? 0,
    extraKids: member.extra_kids ?? 0,
    isDependent: member.is_dependent,
  }));

  const phase = tripPhase(trip.start_date, trip.end_date);
  const ended = phase === "past";
  const isEvent = trip.kind === "event";
  const hasMeals = meals.length > 0;
  // Every new trip auto-gets one empty "Packing" list (create_trip), so
  // gating on lists.length alone is a no-op — it's true the instant the
  // trip exists. What actually makes a trip "brand new" is nothing on any
  // list yet.
  const hasAnyItems = lists.some((l) => l.items.length > 0);

  // A solo trip with a single list IS that list — no index screen between
  // you and the checklist. (Unless the trip is over: then the wrap-up below
  // is the more useful screen.)
  if (!isGroupTrip && lists.length === 1 && !ended) {
    redirect(`/trips/${tripId}/lists/${lists[0].id}`);
  }

  const nextTimeNotes = await getNextTimeNotes(supabase, tripId);
  const openNotes = nextTimeNotes.filter((n) => !n.done);

  // Talk about the trip itself — the bit that isn't about any one item.
  const tripTalkOpen = talkParam === "1";
  const tripThread = threadFor(threads, TRIP_THREAD_KEY);
  // Rolled up per list so a row can say "something's being discussed in
  // here" without you having to open every item to find it.
  const talkForList = (list: ListWithItems) =>
    aggregateThreads(
      threads,
      list.items.map((i) => i.id),
    );

  if (tripTalkOpen && isGroupTrip) {
    try {
      await markThreadRead(supabase, tripId, TRIP_THREAD_KEY);
    } catch {
      // A badge that stays lit beats a broken tab.
    }
  }

  // Only worth the query on an empty trip — that's the one screen where a
  // starter list answers the question in front of you ("what goes in a
  // camping list?") rather than sitting behind a decision to make a list.
  const starterLists =
    lists.length === 0 && !ended
      ? (await getTemplates(supabase, trip.kind)).starter
      : [];

  // "Callum usually brings the tent" — what this trip's crew has packed
  // before, on any trip, that isn't already on a list here. Only worth
  // asking on a trip that hasn't happened yet, and only shown until
  // dismissed for this page load (`?gear=0`) — accepting a suggestion
  // removes it from the list on its own, since it's then already on a list.
  const gearSuggestions =
    !ended && lists.length > 0 && gearParam !== "0"
      ? await suggestGearForTrip(supabase, tripId)
      : [];

  // Gear that crossed households: commitments on lists the claimant's own
  // household doesn't own — after the trip, each is either squared away or
  // still in somebody's boot.
  const memberById = new Map(members.map((m) => [m.id, m]));
  const crossings = ended
    ? lists.flatMap((list) =>
        list.items.flatMap((item) =>
          item.status === "not_needed" || !item.is_gear
            ? []
            : item.claims
                .filter((c) => {
                  const claimant = memberById.get(c.trip_member_id);
                  if (!claimant) return false;
                  // On a household's own list nothing crosses, and on your
                  // own personal list nothing left your hands; on group
                  // lists every commitment on durable equipment is gear
                  // lent to the group (a consumable never "comes home").
                  return (
                    list.subgroup_id === null &&
                    list.owner_member_id === null &&
                    isGroupTrip
                  );
                })
                .map((c) => ({ list, item, claim: c })),
        ),
      )
    : [];

  // Gear borrowed from someone outside the trip entirely — a neighbour, a
  // friend — who has no trip_members row for a claim to attach to (0088).
  // A plain annotation on the item, independent of claims; merged into the
  // same wrap-up list as household crossings below so the section reads as
  // one unified "things to return" list rather than two headed ones.
  const borrowedItems = ended
    ? lists.flatMap((list) =>
        list.items
          .filter((item) => item.borrowed_from !== null)
          .map((item) => ({ list, item })),
      )
    : [];

  type ReturnRow = {
    key: string;
    name: string;
    subLabel: string;
    returned: boolean;
    avatar: { memberId: string; name: string; color: string | null } | null;
    action: (formData: FormData) => Promise<void>;
    idField: { name: string; value: string };
  };

  const returnRows: ReturnRow[] = [
    ...crossings.map(({ item, claim }): ReturnRow => {
      const claimant = memberById.get(claim.trip_member_id);
      return {
        key: `claim-${claim.id}`,
        name: item.name,
        subLabel: `${claimant?.display_name ?? "Someone"} brought it`,
        returned: claim.returned_at !== null,
        avatar: claimant
          ? {
              memberId: claimant.id,
              name: claimant.display_name,
              color: claimant.avatar_color,
            }
          : null,
        action: setClaimReturnedAction,
        idField: { name: "claim_id", value: claim.id },
      };
    }),
    ...borrowedItems.map(
      ({ item }): ReturnRow => ({
        key: `borrowed-${item.id}`,
        name: item.name,
        subLabel: `Borrowed from ${item.borrowed_from}`,
        returned: item.borrowed_returned_at !== null,
        avatar: null,
        action: setItemBorrowedReturnedAction,
        idField: { name: "item_id", value: item.id },
      }),
    ),
  ];

  const mySubgroup =
    subgroups.find((s) => s.id === currentMember?.subgroup_id) ?? null;
  // Only ever your own — RLS doesn't return anyone else's.
  const personalLists = lists.filter((l) => l.owner_member_id !== null);
  const sharedLists = lists.filter((l) => l.owner_member_id === null);
  // Sections exist to answer "whose is this". A personal list raises that
  // question on its own, so one is enough to switch them on even where
  // there are no households at all.
  const useSections = subgroups.length > 0 || personalLists.length > 0;

  // A group trip/event whose *shared* work is a single list has nothing to
  // index — that one list IS the workspace. Unlike the solo redirect above,
  // this can't just redirect to the list page: a group trip's Mine/Meals/
  // People tabs live on this same layout, and list detail deliberately sits
  // outside it (its own back row) — redirecting would strand them behind an
  // extra back-tap on every single visit. So the list's items render right
  // here instead of behind a collapsed summary card, which is exactly the
  // card a first-time user (with nothing to compare it to) read as inert
  // metadata rather than something to tap into.
  //
  // Counted over shared lists, not all of them, so making one private list
  // for yourself doesn't quietly fold the group's list back into a card.
  const soleList =
    isGroupTrip && subgroups.length === 0 && sharedLists.length === 1 && !ended
      ? sharedLists[0]
      : null;

  // Needed to open an item's sheet in place on this page (see ItemSheetSlot
  // below) — only worth fetching when there's actually a sole list to open
  // items from.
  const soleListCategories = soleList
    ? await getTripCategories(supabase, tripId)
    : [];
  const soleListAssignableMembers = soleList
    ? assignableMembersForList(soleList, members)
    : [];
  // Filter/search/category/person-grouping state, shared with the full list
  // page via `computeListViewState` (`@/lib/list-view`) so "categorize this
  // item set" has exactly one implementation. Only worth computing when
  // there's actually a sole list to filter.
  const soleListView = soleList
    ? computeListViewState(soleList.items, members, currentMember?.id ?? null, {
        filter: filterParam,
        category: categoryParam,
        who: whoParam,
        q: qParam,
        select: selectParam,
      },
      { byCourse: isDinner },
      )
    : null;
  const soleListItemThreads: Record<string, Thread> = soleList
    ? Object.fromEntries(
        soleList.items.map((item) => [item.id, threadFor(threads, item.id)]),
      )
    : {};
  const memberNames = Object.fromEntries(
    members.map((m) => [m.id, m.display_name]),
  );
  const mealNames = Object.fromEntries(meals.map((m) => [m.id, m.name]));

  const groupLists = lists.filter((l) => !l.subgroup_id && !l.owner_member_id);
  const myLists = mySubgroup
    ? lists.filter((l) => l.subgroup_id === mySubgroup.id)
    : [];
  const otherSubgroups = subgroups.filter((s) => s.id !== mySubgroup?.id);
  // A household with no list of its own has nothing to caption. Gating the
  // section on the households themselves left a heading and a dangling dashed
  // rule over empty space on the screen a fresh joiner lands on.
  const otherHouseholdLists = otherSubgroups.flatMap((sg) =>
    lists
      .filter((l) => l.subgroup_id === sg.id)
      .map((list) => ({ list, subgroup: sg })),
  );
  const openAsks = asks.filter((a) => a.status === "open");

  // A first-time "here's what to do" for someone who just joined. The
  // client prompt reads the same commitment fact from the live trip store,
  // so it disappears in the interaction that creates the first commitment,
  // not only after a reload. Offers remain questions and don't dismiss it.
  const hasMyCommitment = currentMember
    ? memberHasCommitment(lists, currentMember.id)
    : false;
  // Mirrors firstContributionLanding's `writableShared` (activation.ts):
  // whole-group lists plus the member's own subgroup lists, so a gap that
  // only exists in the member's own household list still surfaces the
  // prompt they were just routed to at join time.
  const writableSharedLists = [...groupLists, ...myLists];
  const writableSharedGapCountByListId = new Map<string, number>();
  for (const g of gapsAcrossLists(writableSharedLists)) {
    writableSharedGapCountByListId.set(
      g.list.id,
      (writableSharedGapCountByListId.get(g.list.id) ?? 0) + 1,
    );
  }
  const mostNeededGroupList = writableSharedLists.reduce<ListWithItems | null>(
    (best, list) => {
      const count = writableSharedGapCountByListId.get(list.id) ?? 0;
      if (count === 0) return best;
      if (!best || count > (writableSharedGapCountByListId.get(best.id) ?? 0)) {
        return list;
      }
      return best;
    },
    null,
  );
  const showJoinedPrompt =
    !!currentMember &&
    shouldShowFirstContributionPrompt({
      isOwner: currentMember.role === "owner",
      ended,
      hasCommitment: hasMyCommitment,
      hasGapList: mostNeededGroupList !== null,
    });
  const joinedPromptHref = mostNeededGroupList
    ? firstContributionHref({
        tripId,
        listId: mostNeededGroupList.id,
        inlineListId: soleList?.id ?? null,
      })
    : null;
  const joinedPromptShowingGaps =
    soleList?.id === mostNeededGroupList?.id && soleListView?.filter === "gaps";

  // A list is only worth offering to publish once it's actually proven —
  // the wrap-up moment, not empty-list setup. Only lists this member can
  // write to and that aren't already published as a public template.
  // Whole-group and your own household's lists take priority over another
  // household's — the owner-until-joined exception makes those technically
  // writable too, but they're not what you'd expect to be offered first.
  const myTemplates = ended && user ? (await getTemplates(supabase, trip.kind, user.id)).mine : [];
  const publishPriority = [
    ...groupLists,
    ...myLists,
    ...lists.filter((l) => l.subgroup_id && l.subgroup_id !== mySubgroup?.id),
  ];
  const publishableList = ended
    ? (publishPriority.find(
        (l) =>
          l.items.length > 0 &&
          canWriteList(l, currentMember, members) &&
          !myTemplates.some(
            (t) => t.source_list_id === l.id && t.visibility === "public",
          ),
      ) ?? null)
    : null;

  // Rendered in two places — beside the sections, and under the inline sole
  // list — so a private list of your own never costs you the inlined group
  // list. No coverage vocabulary in here: "needs someone" and "covered" are
  // about the group, and there is no group.
  const personalSection = personalLists.length > 0 && (
    <section className={AIR.section}>
      <SectionHeader
        title="Just you"
        note="nobody else can see these"
        tone="pine"
        locked
      />
      <div className={`${AIR.tight} -mx-3 border-b border-hairline`}>
        {personalLists.map((list) => (
          <ListRow
            key={list.id}
            list={list}
            tripId={tripId}
            showGaps={false}
            showGroupInfo={false}
            packedAdj={v.packedAdj}
            talk={null}
          />
        ))}
      </div>
    </section>
  );

  const tripBase = `/trips/${tripId}`;
  // Category (flat, default) or person — mirrors the full list page's own
  // ?group=person toggle. Only meaningful when soleList exists. Client-side
  // (see GroupViewProvider): SoleListSection's toggle and ItemSheetSlot's
  // own live-group append (rather than this server-computed value) are what
  // keep both the toggle and closing the sheet instant and in sync.
  const soleListGroup: "category" | "person" =
    groupParam === "person" ? "person" : "category";
  // Current filter/search state, no `group` — ItemSheetSlot appends the
  // *live* client-side group itself, same reasoning as the full list page's
  // own `sheetBaseNoGroup`. Falls back to the bare trip URL when there's no
  // sole list (and so no filter state) to carry.
  const soleListSheetBase = soleListView
    ? listUrl(tripBase, {
        filter: soleListView.filter,
        category: soleListView.activeCategory,
        who: soleListView.activeWho,
        query: soleListView.query,
        select: soleListView.selecting,
      })
    : tripBase;
  // Suppress the item sheet while the bulk-delete confirm dialog owns the
  // screen, same reasoning as the full list page's own `suppressed` flag.
  const soleListConfirmingBulkDelete =
    confirmParam === "bulk-delete" &&
    !!soleList &&
    canWriteList(soleList, currentMember, members);
  // Same suppression, for the single-item delete confirm step — mirrors
  // SoleListSection's own computation (see the comment there) since the
  // item sheet lives outside it, in this page's own ItemSheetSlot.
  const soleListDeleteItemTarget = soleList
    ? (soleList.items.find((i) => i.id === openItemId) ?? null)
    : null;
  const soleListDeleteItemClaimants = soleListDeleteItemTarget
    ? otherClaimants(soleListDeleteItemTarget, currentMember?.id ?? null)
    : [];
  const soleListConfirmingDeleteItem =
    confirmParam === "delete-item" &&
    !!soleList &&
    canWriteList(soleList, currentMember, members) &&
    !!soleListDeleteItemTarget &&
    soleListDeleteItemClaimants.length > 0;

  // The mid-trip "we should have brought a mallet" inbox. Cheap to add
  // to in the moment it's true; carried into the next trip by cloning.
  // Gated on there being something on a list yet — every trip starts
  // with one empty default list, so lists.length alone never gates
  // anything; this renders as noise on a trip nobody has started
  // packing for otherwise, right next to the "no lists yet, start one
  // below" prompt above. Open notes still show even with no items —
  // once a lesson exists it stays visible to action, it just can't be
  // the trip's first move.
  //
  // While the trip is currently under way, this moves above the item
  // list (captain decision, adversarial UX audit F-01) — a lesson is
  // most likely to occur to someone mid-trip, and the note box was
  // otherwise 3+ screens below the fold. Upcoming/past trips keep it at
  // the foot of the page.
  // Next-time notes already tracked their author (next_time_notes.created_by,
  // since migration 0008) — this just surfaces it, masking-safe via the same
  // `memberById` (trip_members_visible-backed) map every other name lookup
  // on this page uses. A member who's since left the trip (created_by set
  // null on delete) shows no author, same "nowhere to attribute it" logic
  // as a deleted item.
  const openNotesWithAuthor = openNotes.map((note) => ({
    note,
    author: note.created_by ? (memberById.get(note.created_by)?.display_name ?? null) : null,
  }));

  const nextTimeSection = (hasAnyItems || openNotes.length > 0) && (
    <section className={AIR.movement}>
      <SectionHeader title="Next time" note="caught in the moment" />
      {openNotes.length > 0 && (
        <ul className="mt-2.5 flex flex-col gap-1">
          {openNotesWithAuthor.map(({ note, author }) => (
            <li key={note.id} className="flex items-center gap-2">
              <form action={setNextTimeNoteDoneAction} className="flex min-w-0 flex-1">
                <input type="hidden" name="trip_id" value={tripId} />
                <input type="hidden" name="note_id" value={note.id} />
                <input type="hidden" name="done" value="true" />
                <SubmitButton
                  title="Sorted — tick it off"
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-pine-soft/40"
                >
                  <span className="inline-block h-[18px] w-[18px] shrink-0 rounded-full border-2 border-hairline-strong" />
                  <span className="min-w-0 truncate text-[14px] text-ink">
                    {note.note}
                  </span>
                  {author && (
                    <span className="shrink-0 text-[11px] text-faint">
                      — {author}
                    </span>
                  )}
                </SubmitButton>
              </form>
              <form action={deleteNextTimeNoteAction} className="flex">
                <input type="hidden" name="trip_id" value={tripId} />
                <input type="hidden" name="note_id" value={note.id} />
                <SubmitButton
                  title="Remove"
                  className="px-1 text-[13px] text-faint transition-colors hover:text-ink"
                >
                  ×
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
      )}
      <form action={addNextTimeNoteAction} className="mt-2.5 flex gap-2">
        <input type="hidden" name="trip_id" value={tripId} />
        <input
          name="note"
          placeholder={
            openNotes.length > 0
              ? "Anything else?"
              : isDinner
                ? "e.g. start the turkey earlier, one more bag of ice…"
                : "e.g. bring a mallet, two lighters isn't enough…"
          }
          className="min-w-0 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[13.5px] placeholder:text-faint focus:border-pine focus:outline-none"
        />
        <SubmitButton
          className="shrink-0 rounded-lg border border-hairline-strong px-3.5 py-2 text-[13px] font-medium text-muted transition-colors hover:border-pine hover:text-pine"
        >
          Note it
        </SubmitButton>
      </form>
    </section>
  );

  return (
    <SheetProvider
      initialOpenItemId={openItemId ?? null}
      initialEditItemId={editItemId ?? null}
    >
    <GroupViewProvider initialGroup={soleListGroup}>
    {/* Every block below declares its own top air (see AIR) — a flex `gap`
        here would add to all of them and quietly make the rhythm uniform
        again. `first-child:mt-0` is what lets each block name the air it
        wants without any of them having to know whether it happens to be
        first on a given trip's state. */}
    <div className="[&>*:first-child]:mt-0">
      {error && (
        <p className="bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      {imported && (
        <p className={`${AIR.tight} bg-ok-soft px-3 py-2 text-[13px] text-ok-deep`}>
          {imported}
        </p>
      )}

      {showJoinedPrompt && currentMember && joinedPromptHref && (
        <FirstContributionPrompt
          currentMemberId={currentMember.id}
          gapsHref={joinedPromptHref}
          showingGaps={joinedPromptShowingGaps}
        />
      )}

      {gearSuggestions.length > 0 && !showJoinedPrompt && (
        <section className={AIR.section}>
          <SectionHeader
            title="Usually brought"
            tone="pine"
            trailing={
              <Link
                href={`/trips/${tripId}?gear=0`}
                className="text-[12px] text-faint transition-colors hover:text-ink"
              >
                Not now
              </Link>
            }
          />
          <div className={`${AIR.tight} -mx-3 border-b border-hairline`}>
            {gearSuggestions.map((s) => (
              <GearSuggestionRow
                key={s.person_gear_id + s.trip_member_id}
                tripId={tripId}
                personGearId={s.person_gear_id}
                memberId={s.trip_member_id}
                listId={s.suggested_list_id ?? ""}
                disabled={!s.suggested_list_id}
                label={
                  <>
                    <span className="font-medium text-ink">
                      {s.trip_member_id === currentMember?.id
                        ? "You"
                        : s.display_name}
                    </span>{" "}
                    usually brings <span className="text-ink">{s.name}</span>
                  </>
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* The trip after the trip: returns and the next one. */}
      {ended && (
        // Was a pine box wrapping two more boxes and a form — three nested
        // containers, the deepest stack on the page. Now one ruled section
        // whose three parts are told apart by a hairline and their own air.
        <section className={AIR.section}>
          <div>
            <SectionHeader title="Wrap up" tone="pine" />
            {returnRows.length > 0 ? (
              <>
                <p className="mt-2 text-[13.5px] text-muted">
                  {isEvent
                    ? "Kit on loan — back where it lives?"
                    : "Gear on loan — back where it lives?"}
                </p>
                <div className="-mx-3 mt-2.5 border-b border-hairline">
                  {returnRows.map((row) => (
                    <form
                      key={row.key}
                      action={row.action}
                      className="border-b border-hairline last:border-0"
                    >
                      <input type="hidden" name="trip_id" value={tripId} />
                      <input
                        type="hidden"
                        name={row.idField.name}
                        value={row.idField.value}
                      />
                      <input
                        type="hidden"
                        name="returned"
                        value={row.returned ? "false" : "true"}
                      />
                      <SubmitButton
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-pine-soft/30"
                      >
                        {row.returned ? (
                          <span className="inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full bg-ok text-white">
                            <svg
                              viewBox="0 0 20 20"
                              className="h-3 w-3"
                              aria-hidden="true"
                            >
                              <path
                                d="M5 10.5l3.2 3.2L15 7"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </span>
                        ) : (
                          <span className="inline-block h-[20px] w-[20px] shrink-0 rounded-full border-2 border-hairline-strong" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-[14px] font-medium ${row.returned ? "text-faint" : "text-ink"}`}
                          >
                            {row.name}
                          </span>
                          <span className="block text-[12px] text-muted">
                            {row.subLabel}
                          </span>
                        </span>
                        {row.avatar && (
                          <Avatar
                            memberId={row.avatar.memberId}
                            name={row.avatar.name}
                            color={row.avatar.color}
                            size="sm"
                          />
                        )}
                      </SubmitButton>
                    </form>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-2 text-[13.5px] text-muted">
                {isEvent ? "That's a wrap." : "Trip's over."} Do it again from
                here and everything — lists, people, households
                {openNotes.length > 0 ? ", lessons" : ""} — comes along, reset
                and ready.
              </p>
            )}
          </div>

          {/* "Everything fits" travels further than an invite link — the
              group chat, a friend's Instagram Story — so it carries its own
              capability token (never share_token) and never auto-includes a
              next-time note, since that's free text someone could regret
              broadcasting. */}
          <div className="mt-7 border-t border-hairline pt-4">
            <h3 className="stencil text-faint">Share your recap</h3>
            <p className="mt-1.5 text-[13px] text-muted">
              A card for the group chat — dates, what got {v.packedAdj},
              {isGroupTrip ? " who brought what" : " and the rest"}.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <InviteLink
                path={`/debrief/${trip.debrief_token}`}
                codeClassName="min-w-0 flex-1 truncate rounded-lg border border-hairline bg-canvas px-3 py-2 font-mono text-[12px]"
                shareTitle={`${trip.name} — recap`}
                shareText="Everything fits."
              />
            </div>
            <a
              href={`/debrief/${trip.debrief_token}/opengraph-image`}
              className="mt-2 inline-block text-[12.5px] text-muted underline underline-offset-2 transition-colors hover:text-pine"
            >
              Save the image
            </a>

            {openNotes.length > 0 && (
              <div className="mt-3 border-t border-hairline pt-3">
                <p className="text-[12.5px] text-faint">
                  Feature a note on the card? Optional — nothing goes on it
                  unless you pick one.
                </p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  <li>
                    <form action={setDebriefNoteAction} className="flex">
                      <input type="hidden" name="trip_id" value={tripId} />
                      <SubmitButton
                        className={`w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                          trip.debrief_note_id === null
                            ? "font-medium text-pine"
                            : "text-faint hover:bg-pine-soft/30"
                        }`}
                      >
                        None
                      </SubmitButton>
                    </form>
                  </li>
                  {openNotes.map((note) => (
                    <li key={note.id}>
                      <form action={setDebriefNoteAction} className="flex">
                        <input type="hidden" name="trip_id" value={tripId} />
                        <input type="hidden" name="note_id" value={note.id} />
                        <SubmitButton
                          className={`w-full truncate rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                            trip.debrief_note_id === note.id
                              ? "bg-pine-soft/60 font-medium text-pine"
                              : "text-muted hover:bg-pine-soft/30"
                          }`}
                        >
                          {note.note}
                        </SubmitButton>
                      </form>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {publishableList && (
            <p className="mt-5 text-[12.5px] text-muted">
              Worth keeping?{" "}
              <Link
                href={`/trips/${tripId}/lists/${publishableList.id}`}
                className="font-medium text-pine underline-offset-2 hover:underline"
              >
                Publish &ldquo;{publishableList.name}&rdquo; to the web
              </Link>{" "}
              — anyone can find it, no account needed.
            </p>
          )}

          {/* A repeat trip is often "same again next year" before a date is
              picked, so its control opens on "just the year". An event repeats
              on a specific day (the next Sunday), so it opens on exact dates,
              empty, for the organiser to fill in. */}
          <form
            id="clone-trip"
            action={cloneTripAction}
            className="mt-7 flex flex-col gap-3 border-t border-hairline pt-4 scroll-mt-4"
          >
            <input type="hidden" name="trip_id" value={tripId} />
            <input type="hidden" name="kind" value={trip.kind} />
            <input
              name="location"
              defaultValue={trip.location ?? ""}
              placeholder="Where? — same place, or somewhere new"
              aria-label="Where"
              className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
            />
            <input type="hidden" name="type" value={trip.type ?? ""} />
            {isEvent ? (
              <EventWhenFields idPrefix="clone-event" />
            ) : (
              <TripWhenFields
                idPrefix="clone-trip"
                precision="year"
                startDate={`${new Date().getFullYear() + 1}-01-01`}
              />
            )}
            <input
              name="name"
              placeholder="Call it something? Otherwise we'll name it from the above"
              aria-label={`New ${v.noun} name`}
              className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
            />
            <SubmitButton
              className="self-start rounded-lg bg-pine px-4 py-2 text-[13.5px] font-semibold text-white transition-colors hover:bg-pine-deep"
            >
              {v.cloneCta}
            </SubmitButton>
          </form>
        </section>
      )}

      {phase === "current" && nextTimeSection}

      {lists.length === 0 && (
        <>
          <p className={`${AIR.section} text-[14px] text-muted`}>
            {starterLists.length > 0
              ? "Start from a ready-made list, or make your own below — you can change anything once it's in."
              : "No lists yet — start one below."}
          </p>

          {/* One tap, no form: a starter list is most useful to someone
              staring at an empty trip who doesn't yet know what a packing
              list for this even contains. Sending them to /lists/new to
              scroll past Name, Kind and Whose-list first is asking them to
              make three decisions before the helpful bit. */}
          {starterLists.length > 0 && (
            <div className="-mx-3 mt-3 border-y border-hairline">
              {starterLists.map((t) => (
                <form key={t.id} action={createListAction}>
                  <input type="hidden" name="trip_id" value={tripId} />
                  <input type="hidden" name="template_id" value={t.id} />
                  <SubmitButton
                    className="flex w-full items-center gap-3 border-b border-hairline px-3 py-3 text-left transition-colors last:border-0 hover:bg-pine-soft/40"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14.5px] font-semibold text-ink">
                        {t.name}
                      </span>
                      {t.description && (
                        <span className="block text-[12.5px] leading-snug text-muted">
                          {t.description}
                        </span>
                      )}
                    </span>
                    <span className="stencil shrink-0 text-faint" aria-hidden="true">
                      Add
                    </span>
                  </SubmitButton>
                </form>
              ))}
            </div>
          )}
        </>
      )}

      {/* THE LIST INDEX — the thing you came for, and the block the rest of
          the page's air is measured against. It used to be three (sometimes
          five) bordered white/dashed cards; it is now one ruled column per
          scope, sitting on the paper under its own caption. `first-child:
          mt-0` again, because which scope leads depends on the trip. */}
      <div
        className={`${showJoinedPrompt ? AIR.tight : AIR.movement} [&>*:first-child]:mt-0`}
      >
      {soleList && soleListView ? (
        <>
          {isDinner && (
            <div className="mb-6">
              {trip.venue_notes && (
                <p className="text-[14px] text-muted">{trip.venue_notes}</p>
              )}
              {currentMember && (
                <DinnerRsvpForm
                  tripId={tripId}
                  memberId={currentMember.id}
                  attendance={currentMember.attendance ?? null}
                  extraAdults={currentMember.extra_adults ?? 0}
                  extraKids={currentMember.extra_kids ?? 0}
                  full={
                    !confirmedRsvpFits(dinnerMembers, trip.max_headcount ?? null, {
                      attendance: "in",
                      extraAdults: currentMember.extra_adults ?? 0,
                      extraKids: currentMember.extra_kids ?? 0,
                      replacingId: currentMember.id,
                    })
                  }
                  returnTo={`/trips/${tripId}`}
                />
              )}
            </div>
          )}
          <SoleListSection
            listId={soleList.id}
            listKind={soleList.kind}
            tripId={tripId}
            items={soleList.items}
            view={soleListView}
            group={soleListGroup}
            currentMemberId={currentMember?.id ?? null}
            currentMember={
              currentMember
                ? {
                    id: currentMember.id,
                    display_name: currentMember.display_name,
                    avatar_color: currentMember.avatar_color,
                  }
                : null
            }
            canWrite={canWriteList(soleList, currentMember, members)}
            vocab={v}
            itemThreads={soleListItemThreads}
            memberNames={memberNames}
            mealNames={mealNames}
            members={members}
            usedCategories={soleListCategories}
            confirmParam={confirmParam}
            bulkDeleteItemsParam={bulkDeleteItemsParam}
            openItemId={openItemId}
            isGroupTrip={isGroupTrip}
            addNameParam={addNameParam}
            addCategoryParam={addCategoryParam}
            addQuantityParam={addQuantityParam}
            addedParam={addedParam}
            addedIdParam={addedIdParam}
            addedClaimIdParam={addedClaimIdParam}
            prioritizeItems={showJoinedPrompt}
            isDinner={isDinner}
            addCourseParam={addCourseParam}
            addArrivalParam={addArrivalParam}
            addContainsParam={addContainsParam}
            addProposalParam={addProposalParam}
            isDinnerHost={currentMember?.role === "owner"}
            isDemo={trip.is_demo === true}
          />
          {isDinner && (
            <div className={AIR.movement}>
              <DinnerRoles
                tripId={tripId}
                currentMemberId={currentMember?.id ?? null}
                returnTo={`/trips/${tripId}`}
                serverRoles={dinnerRoles.map((role) => ({
                  id: role.id,
                  memberId: role.member_id,
                  memberName:
                    members.find((member) => member.id === role.member_id)?.display_name ??
                    "Someone",
                  roleKind: role.role_kind,
                  course: isDinnerCourse(role.course) ? role.course : null,
                  label: role.label,
                }))}
              />
              {currentMember?.role === "owner" && (
                <DinnerDetailsForm
                  tripId={tripId}
                  idea={trip.idea || trip.name}
                  venue={trip.venue || trip.location || ""}
                  venueNotes={trip.venue_notes ?? ""}
                  ovenCount={trip.oven_count ?? 2}
                  maxHeadcount={trip.max_headcount ?? null}
                  startDate={trip.start_date}
                  startTime={trip.start_time}
                  returnTo={`/trips/${tripId}`}
                />
              )}
            </div>
          )}
          {personalSection}
        </>
      ) : useSections ? (
        <>
          {groupLists.length > 0 && (
            <section className={AIR.section}>
              <SectionHeader title="Everyone" />
              <div className={`${AIR.tight} -mx-3 border-b border-hairline`}>
                {groupLists.map((list) => (
                  <ListRow
                    key={list.id}
                    list={list}
                    tripId={tripId}
                    showGaps={isGroupTrip}
                    showGroupInfo={isGroupTrip}
                    packedAdj={v.packedAdj}
                    talk={isGroupTrip ? talkForList(list) : null}
                  />
                ))}
              </div>
            </section>
          )}

          {mySubgroup && (
            <section className={AIR.section}>
              <SectionHeader
                title={mySubgroup.name}
                note="your household"
                tone="pine"
              />
              {myLists.length === 0 ? (
                <p className="mt-2 text-[13px] text-faint">
                  Nothing scoped to just your household yet.
                </p>
              ) : (
                <div className={`${AIR.tight} -mx-3 border-b border-hairline`}>
                  {myLists.map((list) => (
                    <ListRow
                      key={list.id}
                      list={list}
                      tripId={tripId}
                      showGaps={isGroupTrip}
                      showGroupInfo={isGroupTrip}
                      packedAdj={v.packedAdj}
                      talk={isGroupTrip ? talkForList(list) : null}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {personalSection}

          {otherHouseholdLists.length > 0 && (
            <section className={AIR.section}>
              <SectionHeader title="Other households" />
              {/* The dash survives, but as the rule *between* rows rather
                  than a box drawn around them — it was always the row's own
                  "sealed" signal, and `OtherHouseholdRow` still draws it. */}
              <div className={`${AIR.tight} -mx-3 border-b border-dashed border-hairline-strong`}>
                {otherHouseholdLists.map(({ list, subgroup }) => (
                  <OtherHouseholdRow
                    key={list.id}
                    list={list}
                    subgroup={subgroup}
                    tripId={tripId}
                    // The sealed look has to stop lying: while nobody in
                    // that household has joined, the owner really can set
                    // their lists up for them.
                    settingUp={canWriteList(list, currentMember, members)}
                    talk={talkForList(list)}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        lists.length > 0 && (
          // No scopes to caption, so this column is opened by a rule of its
          // own rather than by a SectionHeader.
          <div className="-mx-3 border-y border-hairline">
            {lists.map((list) => (
              <ListRow
                key={list.id}
                list={list}
                tripId={tripId}
                showGaps={isGroupTrip}
                showGroupInfo={isGroupTrip}
                packedAdj={v.packedAdj}
                talk={isGroupTrip ? talkForList(list) : null}
              />
            ))}
          </div>
        )
      )}

      <Link
        href={`/trips/${tripId}/lists/new`}
        className={
          soleList
            ? "mt-5 inline-block text-[13px] text-faint transition-colors hover:text-muted"
            : "mt-5 flex items-center gap-2 text-[14px] font-semibold text-pine transition-colors hover:text-pine-deep"
        }
      >
        {soleList ? (
          "+ Add another list"
        ) : (
          <>
            <span aria-hidden="true" className="text-[16px] leading-none">
              +
            </span>
            New list
          </>
        )}
      </Link>
      </div>

      {/* THE FOOTER LEDGER — the trip's odds and ends: share what's needed,
          the food nudge, trip-wide talk. Four bordered panels became four
          hairline-topped rows, and the air *inside* the group is even on
          purpose (§5.5: unevenness is a rule about movements, never about
          rows) while the movement rule above it does the separating. */}
      <div className={`${AIR.movement} flex flex-col gap-4`}>
      {isGroupTrip && (
        <ShareDigestSection
          tripName={trip.name}
          shareToken={trip.share_token}
          serverLists={lists}
          shareableOnly
          openAsks={openAsks}
          ended={ended}
          members={members}
        />
      )}

      {/* Meals only earns a permanent nav slot once it has something on it
          (see TripNav's hasMeals) — otherwise a brand-new trip loses the only
          route to ever adding a first meal. This is that route: quiet, once
          the tab appears the link's job is done. */}
      {!isDinner && !hasMeals && !ended && (
        <Link
          href={`/trips/${tripId}/meals`}
          className="group flex items-center justify-between gap-3 border-t border-hairline pt-3 transition-colors"
        >
          <span className="stencil text-faint transition-colors group-hover:text-pine">
            {isEvent ? "Food" : "Meals"}
          </span>
          <span className="flex items-center gap-2 text-[12.5px] text-muted">
            Plan what you&apos;re {isEvent ? "bringing" : "eating"}
            <span
              aria-hidden="true"
              className="text-faint transition-colors group-hover:text-pine"
            >
              &rsaquo;
            </span>
          </span>
        </Link>
      )}

      {/* The bit that isn't about any one item — "are we still on for
          Friday?". It sits down here, not above the lists: the lists are
          what you came for, and a talk panel at the top would push them
          under the fold on every single visit.

          Collapsed until you ask for it (?talk=1), because opening it is
          what marks it read — and because a trip where nobody has said
          anything shouldn't grow a conversation panel it doesn't need. */}
      {isGroupTrip &&
        (tripTalkOpen ? (
          <section className="border-t border-hairline pt-4">
            <MessageThread
              thread={tripThread}
              tripId={tripId}
              currentMemberId={currentMember?.id ?? null}
              returnTo={`/trips/${tripId}?talk=1`}
              anchor={{}}
              householdName={(id) =>
                id ? (subgroups.find((s) => s.id === id)?.name ?? null) : null
              }
              heading={`About the ${v.noun}`}
              placeholder="Say something to everyone…"
              emptyLine={`Anything that isn't about one thing on a list — when you're setting off, who's driving. Everything else belongs on the item it's about, where it'll still make sense next ${v.noun}.`}
            />
          </section>
        ) : (
          <Link
            href={`/trips/${tripId}?talk=1`}
            prefetch={false}
            scroll={false}
            className="group flex items-center justify-between gap-3 border-t border-hairline pt-3 transition-colors"
          >
            <span className="stencil text-faint transition-colors group-hover:text-pine">
              About the {v.noun}
            </span>
            <span className="flex items-center gap-2">
              {tripThread.messages.length > 0 ? (
                <TalkChip thread={tripThread} />
              ) : (
                <span className="text-[12.5px] text-muted">Say something</span>
              )}
              <span
                aria-hidden="true"
                className="text-faint transition-colors group-hover:text-pine"
              >
                &rsaquo;
              </span>
            </span>
          </Link>
        ))}
      </div>

      {/* Above the item list on a trip currently under way (see the
          nextTimeSection comment near its definition); otherwise it
          stays here, at the foot of the page. */}
      {phase !== "current" && nextTimeSection}

      {soleList && (
        <ItemSheetSlot
          suppressed={soleListConfirmingBulkDelete || soleListConfirmingDeleteItem}
          sheetBase={soleListSheetBase}
          serverItems={soleList.items}
          constants={{
            tripId,
            currentMemberId: currentMember?.id ?? null,
            self: currentMember
              ? {
                  id: currentMember.id,
                  display_name: currentMember.display_name,
                  avatar_color: currentMember.avatar_color,
                }
              : null,
            assignableMembers: soleListAssignableMembers,
            allMembers: members,
            usedCategories: soleListCategories,
            showGroupInfo: isGroupTrip,
            isGroupTrip,
            listScopeLabel: null,
            vocab: v,
            myPersonKey,
            canWrite: canWriteList(soleList, currentMember, members),
            subgroupNames: Object.fromEntries(
              subgroups.map((s) => [s.id, s.name]),
            ),
            mealNames: Object.fromEntries(meals.map((m) => [m.id, m.name])),
            isDinner,
            actorIsHost: currentMember?.role === "owner",
          }}
        />
      )}
    </div>
    </GroupViewProvider>
    </SheetProvider>
  );
}

/**
 * A group trip/event with one list and no households has nothing to index —
 * so its items render right here instead of behind a collapsed "N/M covered"
 * summary card. That card was the whole bug: a first-time user with nothing
 * to compare it to read it as inert status, not something to tap into, and
 * went looking for "New list" instead. Reuses ItemRow as-is (the same row
 * the list's own drill-in page renders), so ticking, claims and per-item
 * talk all work identically. Search, status/category/who filters, the
 * Category/Person toggle and bulk edit are inline here too (Stage 1 of the
 * design investigation) via the same `GroupToggle`/`GroupControls`/
 * `GroupSections` the full list page uses — only add-item, paste-a-list,
 * templates and gear suggestions are still full-list-page-only (a larger,
 * later "Stage 2"), one tap away via the workspace's own escape-hatch link.
 * The list's own name is deliberately not shown here: with only one list on
 * the trip, its name is either the unrenamed "Packing"/"Bring" default
 * (redundant with the trip kind you already know) or a custom name that
 * still isn't doing any navigational work when there's nothing to
 * distinguish it from — same reasoning `ListRow` and `OtherHouseholdRow`
 * don't apply once there's more than one list to tell apart.
 *
 * "Covered" is deliberately not used here: that word describes one household
 * asking another to cover a gap, and there are no households yet — plain
 * packedAdj ("packed", now the same for trip and event) is the truthful word for what's actually
 * happening on a trip this simple. Rendering itself lives in
 * `src/components/SoleListSection.tsx` — a Server Component (the client
 * bits are the composed `GroupToggle`/`GroupControls`/`GroupSections`, same
 * as the full list page), computed from `computeListViewState`
 * (`@/lib/list-view`) so the two pages share one grouping/filter
 * implementation.
 */
