import Link from "next/link";
import { notFound } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import {
  getTemplateItems,
  getTemplates,
  getTripCategories,
  suggestGearForTrip,
} from "@/lib/data/trips";
import { getMyGear } from "@/lib/data/gear";
import { MY_GEAR_DESTINATION } from "@/lib/navigation";
import { asRead, threadFor } from "@/lib/messages";
import {
  assignableMembersForList,
  canWriteList,
  isPersonalList,
} from "@/lib/lists";
import { computeListViewState, type ListViewFilter } from "@/lib/list-view";
import { deleteClaimedItemPrompt, gapsAcrossLists, otherClaimants } from "@/lib/items";
import {
  memberHasCommitment,
  shouldShowFirstContributionPrompt,
} from "@/lib/activation";
import {
  datesAreProvisional,
  formatTimeOfDay,
  formatTripDates,
  leaveLabel,
  tripPhase,
} from "@/lib/dates";
import { isFounder } from "@/lib/ops/founder";
import { AppHeader } from "@/components/AppHeader";
import { ItemSheetSlot } from "@/components/ItemSheetSlot";
import { SheetProvider } from "@/components/SheetProvider";
import { GroupViewProvider } from "@/components/GroupViewProvider";
import { GroupToggle } from "@/components/GroupToggle";
import { GroupControls } from "@/components/GroupControls";
import { GroupSections } from "@/components/GroupSections";
import { ListSubtitleLive } from "@/components/ListSubtitleLive";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AddItemForm } from "@/components/AddItemForm";
import { FirstContributionPrompt } from "@/components/FirstContributionPrompt";
import { ListDesktopRailLayout } from "@/components/ListDesktopRailLayout";
import { PasteListLink } from "@/components/PasteListLink";
import { DinnerBalance } from "@/components/DinnerBalance";
import { SoleListStatsBlock } from "@/components/SoleListStatsBlock";
import {
  ArrowLeftIcon,
  LockIcon,
  PencilIcon,
  TrashIcon,
  XIcon,
} from "@/components/icons";
import { TemplatePreviewSheet } from "@/components/TemplatePreviewSheet";
import { GearSuggestionRow } from "@/components/GearSuggestionRow";
import { SubmitButton } from "@/components/SubmitButton";
import {
  bulkUpdateItemsAction,
  confirmBulkDeleteAction,
  deleteItemAction,
  deleteListAction,
  renameListAction,
  setListScopeAction,
} from "./actions";
import {
  renameTripAction,
  saveListAsTemplateAction,
  publishListAsTemplateAction,
  publishTemplateToWebAction,
} from "../../actions";
import { InviteLink } from "@/components/InviteLink";
import { WeatherStrip } from "@/components/WeatherStrip";
import { mapsDirectionsUrl } from "@/lib/maps";
import { templateProvenanceLine } from "@/lib/templates";
import type { ListTemplate } from "@/types/models";

type Filter = ListViewFilter;
type Group = "category" | "person";

/**
 * One list, one screen. On a solo trip with a single list this IS the trip —
 * the header takes the trip's name and the back link skips the (redirecting)
 * trip index entirely. That's the artifact's "solo dial": the same item model
 * rendered at its quietest.
 */
export default async function ListPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string; listId: string }>;
  searchParams: Promise<{
    error?: string;
    imported?: string;
    filter?: string;
    category?: string;
    who?: string;
    q?: string;
    select?: string;
    item?: string;
    edit_item?: string;
    confirm?: string;
    items?: string;
    templates?: string;
    template?: string;
    rename?: string;
    gear?: string;
    scope?: string;
    group?: string;
    add_name?: string;
    add_category?: string;
    add_quantity_needed?: string;
    add_notes?: string;
    add_course?: string;
    added?: string;
    added_id?: string;
    added_claim_id?: string;
  }>;
}) {
  const { tripId, listId } = await params;
  const {
    error,
    imported,
    filter: filterParam,
    category: categoryParam,
    who: whoParam,
    q: qParam,
    select: selectParam,
    item: openItemId,
    edit_item: editItemId,
    confirm,
    items: bulkDeleteItemsParam,
    templates: showTemplatesParam,
    template: openTemplateId,
    rename: renameParam,
    gear: gearParam,
    scope: scopeParam,
    group: groupParam,
    add_name: addNameParam,
    add_category: addCategoryParam,
    add_quantity_needed: addQuantityParam,
    add_course: addCourseParam,
    added: addedParam,
    added_id: addedIdParam,
    added_claim_id: addedClaimIdParam,
  } = await searchParams;

  const {
    supabase,
    user,
    trip,
    lists,
    members,
    subgroups,
    meals,
    threads,
    currentMember,
    myPersonKey,
    isGroupTrip,
    vocab: v,
    weather,
  } = await getTripBundle(tripId);
  if (!trip) notFound();

  const list = lists.find((l) => l.id === listId);
  if (!list) notFound();

  const currentMemberId = currentMember?.id ?? null;
  const canWrite = canWriteList(list, currentMember, members);
  const ownerSubgroup = subgroups.find((s) => s.id === list.subgroup_id);
  const mySubgroup =
    subgroups.find((s) => s.id === currentMember?.subgroup_id) ?? null;
  const isPersonal = isPersonalList(list);
  // Coordination vocabulary — coverage, "needs someone", who's bringing what,
  // talking about an item — is about the group. A personal list has no group,
  // so it reads as a plain checklist even on a group trip. (The scope control
  // itself still keys off isGroupTrip: that's how you get back out.)
  const showGroupCoordination = isGroupTrip && !isPersonal;
  const isDinner = trip.is_dinner === true;
  // You can't take a shared list private once anyone else has put something
  // on it — otherwise a member could walk off with the group's packing list.
  // set_list_scope refuses it; this is so the door is visibly shut rather
  // than failing after a click, the same call the account page makes about
  // a delete it knows will be blocked.
  const claimedByOthers = (i: (typeof list.items)[number]) =>
    i.claims.some((c) => c.trip_member_id !== currentMemberId);
  const othersHaveUsedList =
    !isPersonal &&
    list.items.some(
      (i) =>
        (i.created_by !== null && i.created_by !== currentMemberId) ||
        claimedByOthers(i),
    );
  const assignableMembers = assignableMembersForList(list, members);

  // A first-time "here's what to do" for someone who just joined and was
  // routed here by firstContributionLanding (activation.ts) because this
  // list was the most-needed writable one. Mirrors the identical block on
  // the trip tab page (`(tabs)/page.tsx`) — that page owns the prompt for
  // the sole-list/no-subgroup case; this page owns it for the drill-in case
  // a trip with subgroups always routes to (firstContributionHref only
  // inlines onto the trip tab when there are no subgroups).
  const ended = tripPhase(trip.start_date, trip.end_date, trip.date_precision) === "past";
  const groupLists = lists.filter((l) => !l.subgroup_id && !l.owner_member_id);
  const myLists = mySubgroup
    ? lists.filter((l) => l.subgroup_id === mySubgroup.id)
    : [];
  const writableSharedLists = [...groupLists, ...myLists];
  const writableSharedGapCountByListId = new Map<string, number>();
  for (const g of gapsAcrossLists(writableSharedLists)) {
    writableSharedGapCountByListId.set(
      g.list.id,
      (writableSharedGapCountByListId.get(g.list.id) ?? 0) + 1,
    );
  }
  const mostNeededGroupList = writableSharedLists.reduce<
    (typeof writableSharedLists)[number] | null
  >((best, l) => {
    const count = writableSharedGapCountByListId.get(l.id) ?? 0;
    if (count === 0) return best;
    if (!best || count > (writableSharedGapCountByListId.get(best.id) ?? 0)) {
      return l;
    }
    return best;
  }, null);
  const hasMyCommitment = currentMember
    ? memberHasCommitment(lists, currentMember.id)
    : false;
  const showJoinedPrompt =
    !!currentMember &&
    mostNeededGroupList?.id === listId &&
    shouldShowFirstContributionPrompt({
      isOwner: currentMember.role === "owner",
      ended,
      hasCommitment: hasMyCommitment,
      hasGapList: mostNeededGroupList !== null,
    });

  // Offered directly on an empty list (the onboarding moment), or behind a
  // link once there's something here already — no need to fetch either set
  // for a read-only viewer. Independent of categories/gear below, so all four
  // run concurrently rather than adding their latencies.
  const [usedCategories, templatesResult, myGear, crewSuggestions] =
    await Promise.all([
      getTripCategories(supabase, tripId),
      canWrite
        ? getTemplates(supabase, trip.kind, user.id)
        : Promise.resolve({ starter: [], mine: [], shared: [] }),
      canWrite ? getMyGear(supabase) : Promise.resolve([]),
      canWrite && showGroupCoordination
        ? suggestGearForTrip(supabase, tripId)
        : Promise.resolve([]),
    ]);
  const {
    starter: starterTemplates,
    mine: myTemplates,
    shared: sharedTemplates,
  } = templatesResult;
  const showTemplatePicker =
    list.items.length === 0 || showTemplatesParam === "1";
  const hasTemplates =
    starterTemplates.length > 0 ||
    myTemplates.length > 0 ||
    sharedTemplates.length > 0;

  const existingNames = new Set(
    list.items.map((i) => i.name.trim().toLowerCase()),
  );

  // Bridge the caller's cross-trip gear shelf onto *this* list — the
  // discoverable, list-level counterpart to the trip-tab "Usually brought"
  // widget, which a solo one-list trip never reaches (it redirects past the
  // Lists tab). Fetched whenever the user can write here, same as templates
  // above (see the Promise.all); the picker itself is behind ?gear=1. Rows
  // already on the list are filtered out by name, reusing existingNames.
  const gearOpen = gearParam === "1";
  const shelfRows = myGear.filter(
    (g) => !existingNames.has(g.name.trim().toLowerCase()),
  );
  const crewRows = currentMember
    ? crewSuggestions.filter((s) => s.trip_member_id !== currentMember.id)
    : [];
  const openTemplate: ListTemplate | null = openTemplateId
    ? ([...starterTemplates, ...myTemplates, ...sharedTemplates].find(
        (t) => t.id === openTemplateId,
      ) ?? null)
    : null;
  const previewItems = openTemplate
    ? await getTemplateItems(supabase, openTemplate.id)
    : [];

  // Solo trip, single list: this screen is the whole app.
  const soloChecklist = !isGroupTrip && lists.length === 1;

  // This screen replaces the trip page for a solo trip, and the (tabs) layout
  // that normally carries the dates/place subline is bypassed — so mirror that
  // line here, confirming the when/where the user just entered. Same helpers
  // and the same showLocation guard as the layout, so the two read identically.
  const soloDates = formatTripDates(
    trip.start_date,
    trip.end_date,
    trip.date_precision,
  );
  const soloLeave = leaveLabel(
    trip.start_date,
    trip.end_date,
    trip.date_precision,
  );
  const soloPhase = tripPhase(
    trip.start_date,
    trip.end_date,
    trip.date_precision,
  );
  const soloProvisional = datesAreProvisional(trip.date_precision);
  const soloShowLocation =
    trip.location &&
    !trip.name_is_auto &&
    !trip.name.toLowerCase().includes(trip.location.toLowerCase());
  const soloSubline = [
    soloShowLocation ? trip.location : null,
    soloDates,
    formatTimeOfDay(trip.start_time),
  ]
    .filter(Boolean)
    .join(" · ");

  const base = `/trips/${tripId}/lists/${listId}`;

  // Status, category, person and search are independent axes, so every link
  // preserves the others — picking "Kitchen" shouldn't silently drop "still
  // to pack". Shared with the trip page's inline sole-list workspace so
  // "categorize this item set" has exactly one implementation.
  const {
    filter,
    activeCategory,
    activeWho,
    query,
    selecting,
    showSearch,
    categoryNames,
    categoryCounts,
    whoEntries,
    visibleItems,
    categorySections,
    personSections,
  } = computeListViewState(list.items, members, currentMemberId, {
    filter: filterParam,
    category: categoryParam,
    who: whoParam,
    q: qParam,
    select: selectParam,
  }, { byCourse: isDinner });
  // A toggle that reveals one lonely section is noise, not information.
  const showPersonToggle = showGroupCoordination && personSections.length > 1;
  // A personal list has no group to coordinate with, so it must never honor
  // a person-grouping request even if one is somehow present on the URL —
  // same self-healing shape as canWriteList's strict fallback.
  const group: Group =
    showGroupCoordination && groupParam === "person" ? "person" : "category";

  const urlFor = (
    over: {
      filter?: Filter;
      category?: string | null;
      who?: string | null;
      select?: boolean;
      group?: Group | null;
    } = {},
  ) => {
    const f = over.filter ?? filter;
    const cat = over.category !== undefined ? over.category : activeCategory;
    const who = over.who !== undefined ? over.who : activeWho;
    const sel = over.select !== undefined ? over.select : selecting;
    const grp = over.group !== undefined ? over.group : group;
    const params = new URLSearchParams();
    if (f !== "all") params.set("filter", f);
    if (cat) params.set("category", cat);
    if (who) params.set("who", who);
    if (query) params.set("q", query);
    if (sel) params.set("select", "1");
    if (grp === "person") params.set("group", "person");
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const joinedPromptHref = urlFor({ filter: "gaps" });
  const joinedPromptShowingGaps = filter === "gaps";

  // Renaming the trip/event is a URL-driven inline edit on the solo screen —
  // `?rename=1` swaps the title for a form; Cancel just drops the param.
  const renaming = renameParam === "1";
  const cancelRenameHref = urlFor();
  const renameHref = `${cancelRenameHref}${cancelRenameHref.includes("?") ? "&" : "?"}rename=1`;

  // Who can see this list — the same URL-driven inline edit, hung off the
  // scope word in the subtitle rather than a separate settings link, since
  // that word is the thing being changed.
  const scopeHref = `${cancelRenameHref}${cancelRenameHref.includes("?") ? "&" : "?"}scope=1`;
  const changingScope = scopeParam === "1" && canWrite && isGroupTrip;

  // Marking a thread read on open now happens in ItemSheetSlot (client-side,
  // on the store), since a pushState open never runs this render at all —
  // see the comment at the ItemSheetSlot call site below. A direct load with
  // ?item= set still opens the same sheet (ItemSheetSlot reads its initial
  // state from SheetProvider, seeded from this same searchParams value), but
  // the read-mark for that case is also fired by ItemSheetSlot's effect
  // rather than during this render — one mechanism instead of two.
  const sheetBase = urlFor();
  // Without `group` — `GroupSections`/`ItemSheetSlot` append the *live*
  // client-side group to this themselves, so a client-only toggle to
  // Person view is still reflected when a row is opened or the sheet is
  // closed, rather than only after the next real navigation.
  const sheetBaseNoGroup = urlFor({ group: null });
  const withParam = (key: string, value: string) =>
    `${sheetBase}${sheetBase.includes("?") ? "&" : "?"}${key}=${value}`;
  const templatesHref = withParam("templates", "1");
  const gearHref = withParam("gear", "1");
  const templateHrefFor = (templateId: string) =>
    `${templatesHref}&template=${templateId}`;
  const templateCloseHref = showTemplatesParam === "1" ? templatesHref : sheetBase;

  // Plain-object lookups for the client `GroupSections` component — Server
  // Component props crossing to the client should be data, not the Maps
  // used for convenience during this render (same convention `ItemSheetSlot`
  // already uses for `subgroupNames`/`mealNames`).
  const memberNames = Object.fromEntries(
    members.map((m) => [m.id, m.display_name]),
  );
  const mealNames = Object.fromEntries(meals.map((m) => [m.id, m.name]));
  const itemThreads = Object.fromEntries(
    visibleItems.map((item) => [
      item.id,
      item.id === openItemId
        ? asRead(threadFor(threads, item.id))
        : threadFor(threads, item.id),
    ]),
  );
  const stillToLabel = `Still to ${list.kind === "shopping" ? "buy" : "pack"}`;

  // The template this list already published to in-app, if any — the
  // precondition for the further "Publish to the web" step (see 0055). Most
  // recent first (getTemplates orders by created_at desc), and only an
  // in-app-public one counts: the web step never appears before "…and share
  // it" has happened.
  const publishedTemplate =
    myTemplates.find(
      (t) => t.source_list_id === listId && t.visibility === "public",
    ) ?? null;

  const confirmingDelete = confirm === "delete" && canWrite && !soloChecklist;
  const claimCount = list.items.reduce((n, i) => n + i.claims.length, 0);

  // Built as a string rather than interleaved JSX: the sentence reads as one
  // piece here, and JSX would silently eat the spaces around the dashes.
  const deleteConsequences =
    list.items.length === 0
      ? "The list is empty, so nothing goes with it."
      : [
          `${list.items.length} item${list.items.length === 1 ? " goes" : "s go"} with it`,
          claimCount > 0
            ? `, including ${claimCount} claim${claimCount === 1 ? "" : "s"} — whoever was bringing them won't be any more`
            : "",
          ".",
          isPersonal
            ? " Nobody else can see it, so nobody else will notice."
            : ownerSubgroup
              ? ` It's ${ownerSubgroup.name}'s list, so it disappears for them too.`
              : " It's a whole-group list, so it disappears for everyone.",
        ].join("");

  // The bulk-delete confirm step: which of the ticked ids still exist (one
  // may have been edited away by someone else between ticking and
  // confirming), named when there are few enough to read at a glance.
  const bulkDeleteIds = (bulkDeleteItemsParam ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const bulkDeleteItems = list.items.filter((i) => bulkDeleteIds.includes(i.id));
  const confirmingBulkDelete =
    confirm === "bulk-delete" && canWrite && bulkDeleteItems.length > 0;
  const bulkDeleteClaimCount = bulkDeleteItems.reduce(
    (n, i) => n + i.claims.length,
    0,
  );
  const bulkDeleteConsequences = [
    bulkDeleteItems.length <= 6
      ? bulkDeleteItems.map((i) => i.name).join(", ")
      : `${bulkDeleteItems.length} items`,
    bulkDeleteClaimCount > 0
      ? `, including ${bulkDeleteClaimCount} claim${bulkDeleteClaimCount === 1 ? "" : "s"} — whoever was bringing them won't be any more`
      : "",
    ".",
  ].join("");

  // The single-item delete confirm step (ItemSheet's trash icon routes here
  // instead of submitting directly whenever someone else has claimed the
  // item — see otherClaimants in items.ts). `deleteItemTarget` may be gone
  // (edited away between opening the sheet and confirming) or its last claim
  // may have just been withdrawn — confirmingDeleteItem re-checks both
  // server-side rather than trusting the link that got here.
  const deleteItemTarget = list.items.find((i) => i.id === openItemId) ?? null;
  const deleteItemClaimants = deleteItemTarget
    ? otherClaimants(deleteItemTarget, currentMemberId)
    : [];
  const confirmingDeleteItem =
    confirm === "delete-item" &&
    canWrite &&
    !!deleteItemTarget &&
    deleteItemClaimants.length > 0;
  const deleteItemConsequences = deleteItemTarget
    ? `“${deleteItemTarget.name}” goes, and ${
        deleteItemClaimants.length === 1
          ? "their claim"
          : `${deleteItemClaimants.length} people's claims`
      } with it.`
    : "";

  const scopeLabel = soloChecklist
    ? null
    : isPersonal
      ? "Just you"
      : ownerSubgroup
        ? `${ownerSubgroup.name}${canWrite ? "" : " · view only"}`
        : isGroupTrip
          ? "Everyone"
          : null;

  const addItemFormEl = canWrite ? (
    <AddItemForm
      tripId={tripId}
      listId={listId}
      returnTo={base}
      usedCategories={usedCategories}
      isGroupTrip={isGroupTrip}
      isDinner={isDinner}
      isDemo={trip.is_demo === true}
      serverItems={list.items}
      addCourseParam={addCourseParam}
      currentMemberId={currentMemberId}
      addNameParam={addNameParam}
      addCategoryParam={addCategoryParam}
      addQuantityParam={addQuantityParam}
      addedParam={addedParam}
      addedIdParam={addedIdParam}
      addedClaimIdParam={addedClaimIdParam}
      className="mt-4 flex flex-col rounded-xl border border-dashed border-hairline-strong p-4"
      compactAtLg
    />
  ) : null;

  return (
    <SheetProvider
      initialOpenItemId={openItemId ?? null}
      initialEditItemId={editItemId ?? null}
    >
    <GroupViewProvider initialGroup={group}>
      <AppHeader showOps={isFounder(user.email)} width="desktop-wide" />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-2xl px-5 pb-24 pt-6 sm:px-6 sm:pt-10 lg:max-w-6xl"
      >
      <div className="contents lg:block lg:max-w-[39rem]">
      <Link
        href={soloChecklist ? "/" : `/trips/${tripId}`}
        className="stencil inline-flex items-center gap-1 text-faint transition-colors hover:text-ink"
      >
        <ArrowLeftIcon className="h-4 w-4" /> {soloChecklist ? `Your ${v.nounPlural}` : trip.name}
      </Link>

      <div className="mt-2 flex items-start justify-between gap-4">
        <div>
          {/* On the solo screen the title is the trip/event's own name, and
              renaming it is the one settings-ish thing you reach for while
              building the list — so it's editable in place here (URL-driven,
              like the item and confirm sheets) rather than a trip to /edit.
              On a non-solo header the title is the list's own name instead,
              so the same ?rename=1 toggle swaps in a plain rename form for
              that — a list's name has no derived fallback the way a trip's
              does, so an empty box isn't offered as "go back to auto" here. */}
          {/* The heading is two different things: the trip/event's own name
              on a solo screen (Newsreader), or a list object name otherwise
              (Hanken). The rename inputs preserve the same exact boundary. */}
          {canWrite && renaming ? (
            soloChecklist ? (
              <form action={renameTripAction} className="max-w-md">
                <input type="hidden" name="trip_id" value={tripId} />
                <input type="hidden" name="return_to" value={urlFor()} />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    name="name"
                    autoFocus
                    defaultValue={trip.name_is_auto ? "" : trip.name}
                    placeholder={trip.name_is_auto ? trip.name : undefined}
                    aria-label={`Name this ${v.noun}`}
                    className="min-w-48 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 font-display text-[20px] font-bold text-ink focus:border-pine focus:outline-none"
                  />
                  <SubmitButton className="stencil shrink-0 rounded-lg border border-pine bg-pine px-3 py-2 text-white transition-colors">
                    Save
                  </SubmitButton>
                  <Link
                    href={cancelRenameHref}
                    aria-label="Cancel"
                    title="Cancel"
                    className="shrink-0 rounded-lg p-2 text-faint transition-colors hover:text-ink"
                  >
                    <XIcon className="h-4 w-4" />
                  </Link>
                </div>
                <p className="mt-1.5 text-[12.5px] text-muted">
                  {trip.name_is_auto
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
            ) : (
              <form action={renameListAction} className="max-w-md">
                <input type="hidden" name="trip_id" value={tripId} />
                <input type="hidden" name="list_id" value={listId} />
                <input type="hidden" name="return_to" value={urlFor()} />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    name="name"
                    autoFocus
                    defaultValue={list.name}
                    aria-label="Name this list"
                    className="min-w-48 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[20px] font-bold text-ink focus:border-pine focus:outline-none"
                  />
                  <SubmitButton className="stencil shrink-0 rounded-lg border border-pine bg-pine px-3 py-2 text-white transition-colors">
                    Save
                  </SubmitButton>
                  <Link
                    href={cancelRenameHref}
                    aria-label="Cancel"
                    title="Cancel"
                    className="shrink-0 rounded-lg p-2 text-faint transition-colors hover:text-ink"
                  >
                    <XIcon className="h-4 w-4" />
                  </Link>
                </div>
              </form>
            )
          ) : (
            <h1
              className={`text-[28px] font-bold leading-tight text-ink sm:text-[32px] ${
                soloChecklist ? "font-display" : ""
              }`}
            >
              {soloChecklist ? trip.name : list.name}
              {/* Rename lives on the title itself — the affordance sits on the
                  thing it edits. A pencil is unambiguous, but labelled all the
                  same (aria-label + <title> tooltip) so it isn't mystery-meat
                  for a screen reader or an unsure first-timer. */}
              {canWrite && (
                <Link
                  href={renameHref}
                  aria-label={soloChecklist ? `Rename this ${v.noun}` : "Rename this list"}
                  title="Rename"
                  className="ml-[7px] -mr-[3px] -mt-[3px] -mb-[3px] inline-flex translate-y-[-2px] items-center align-middle p-[3px] text-faint transition-colors hover:text-pine"
                >
                  <PencilIcon className="h-[18px] w-[18px]" />
                </Link>
              )}
            </h1>
          )}
          {isDinner ? (
            <DinnerBalance
              tripId={tripId}
              listId={listId}
              serverItems={list.items}
              ideaPath={`/trips/${tripId}/lists/${listId}`}
              canWrite={canWrite}
              isHost={currentMember?.role === "owner"}
              isDemo={trip.is_demo === true}
            />
          ) : (
          <ListSubtitleLive
            listId={listId}
            serverItems={list.items}
            soloChecklist={soloChecklist}
            soloSubline={soloSubline}
            soloProvisional={soloProvisional}
            soloLeaveLabel={
              soloLeave
                ? soloProvisional
                  ? soloLeave
                  : `${v.startVerb} ${soloLeave}`
                : null
            }
            soloPhase={soloPhase}
            isShopping={list.kind === "shopping"}
            packedAdj={v.packedAdj}
            directionsHref={trip.postcode ? mapsDirectionsUrl(trip.postcode) : null}
            scopeLabel={scopeLabel}
            canWrite={canWrite}
            isGroupTrip={isGroupTrip}
            scopeHref={scopeHref}
            isPersonal={isPersonal}
            desktopStatsRail
          />
          )}
          {soloChecklist && weather && <WeatherStrip weather={weather} />}
        </div>
        {canWrite && !soloChecklist && (
          <Link
            href={`${sheetBase}${sheetBase.includes("?") ? "&" : "?"}confirm=delete`}
            aria-label="Delete"
            title="Delete"
            className="-mx-1 -mb-1 px-1 pb-1 pt-2 text-faint transition-colors hover:text-danger"
          >
            <TrashIcon className="h-4 w-4" />
          </Link>
        )}
        {/* On a one-list solo trip this screen replaces the trip page
            entirely, so it has to carry the way in to people and settings.
            (Rename is the pencil on the title, so it's the only link here.)
            "Invite someone" rather than "Who's coming": while it's still just
            you, the honest next step is adding the first person, not reviewing
            a roster that doesn't exist yet. Becomes the People tab the moment
            there's a second packer. */}
        {soloChecklist && !renaming && (
          <Link
            href={`/trips/${tripId}/people`}
            className="stencil inline-flex shrink-0 items-center gap-1.5 pt-2 text-faint transition-colors hover:text-pine"
          >
            {/* A person-plus glyph in the pencil's idiom — the plus says
                "add", matching the invite action. Decorative; the label
                carries the meaning. */}
            <svg
              viewBox="0 0 24 24"
              className="h-[15px] w-[15px]"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="9" cy="8" r="3.5" />
              <path d="M3 20a6 6 0 0 1 12 0" />
              <path d="M19 8v6" />
              <path d="M16 11h6" />
            </svg>
            Invite someone
          </Link>
        )}
      </div>

      {/* Scope is the thing people get wrong first — you build a list, then
          realise it's yours alone, or the opposite. Going *to* Just me only
          takes things away, so it goes straight through; coming back out
          publishes everything on the list at once, which is why that
          direction says so before you press it. */}
      {changingScope && (
        <form
          action={setListScopeAction}
          className="mt-4 rounded-xl border border-hairline bg-surface p-4"
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="list_id" value={listId} />
          <p className="stencil text-faint">Who can see it?</p>
          <div className="mt-2 overflow-hidden rounded-xl border border-hairline">
            {[
              {
                value: "everyone",
                checked: !isPersonal && !ownerSubgroup,
                label: "Everyone",
                hint: `All ${members.length} can add, claim and edit`,
                lock: false,
              },
              ...(mySubgroup
                ? [
                    {
                      value: mySubgroup.id,
                      checked: list.subgroup_id === mySubgroup.id,
                      label: mySubgroup.name,
                      hint: "Others can see it — only your household can touch it",
                      lock: false,
                    },
                  ]
                : []),
              {
                value: "personal",
                checked: isPersonal,
                label: "Just me",
                hint: othersHaveUsedList
                  ? "Someone else has already put things on this list"
                  : "Nobody else on the trip can see it",
                lock: true,
                disabled: othersHaveUsedList,
              },
            ].map((opt) => (
              <label
                key={opt.value}
                className={`flex items-start gap-3 border-b border-hairline px-4 py-3 transition-colors last:border-0 ${
                  "disabled" in opt && opt.disabled
                    ? "cursor-not-allowed opacity-55"
                    : "cursor-pointer has-[:checked]:bg-pine-soft/60"
                }`}
              >
                <input
                  type="radio"
                  name="scope"
                  value={opt.value}
                  defaultChecked={opt.checked}
                  disabled={"disabled" in opt && opt.disabled}
                  className="mt-0.5 h-[18px] w-[18px] shrink-0 appearance-none rounded-full border border-hairline-strong transition-colors checked:border-[5px] checked:border-pine"
                />
                <span>
                  <span className="flex items-center gap-1.5 text-[14.5px] font-semibold text-ink">
                    {opt.lock && <LockIcon className="h-[15px] w-[15px] text-faint" />}
                    {opt.label}
                  </span>
                  <span className="block text-[12.5px] text-muted">
                    {opt.hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
          {isPersonal && (
            <p className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-[12.5px] font-medium text-amber-deep">
              Moving it out of &ldquo;Just me&rdquo; shows{" "}
              {list.items.length === 1
                ? "the item on it"
                : `all ${list.items.length} items on it`}{" "}
              to everyone on the {v.noun}.
            </p>
          )}
          <div className="mt-3 flex items-center gap-3">
            <SubmitButton className="rounded-lg bg-pine px-4 py-2 text-[14px] font-semibold text-white transition-colors hover:bg-pine-deep">
              Save
            </SubmitButton>
            <Link
              href={cancelRenameHref}
              className="stencil text-faint transition-colors hover:text-ink"
            >
              Cancel
            </Link>
          </div>
        </form>
      )}

      {error && (
        <p className="mt-4 rounded-lg bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      {imported && (
        <p className="mt-4 rounded-lg bg-ok-soft px-3 py-2 text-[13px] text-ok-deep">
          {imported}
        </p>
      )}

      {showJoinedPrompt && currentMember && (
        <div className="mt-4">
          <FirstContributionPrompt
            currentMemberId={currentMember.id}
            gapsHref={joinedPromptHref}
            showingGaps={joinedPromptShowingGaps}
          />
        </div>
      )}
      </div>

      <ListDesktopRailLayout
        tools={
          <>
            {/* The title block keeps this same live coverage summary below
                lg. On desktop it moves here rather than rendering twice. */}
            <div className="hidden lg:block">
              {isDinner ? (
                <DinnerBalance
              tripId={tripId}
              listId={listId}
              serverItems={list.items}
              ideaPath={`/trips/${tripId}/lists/${listId}`}
              canWrite={canWrite}
              isHost={currentMember?.role === "owner"}
              isDemo={trip.is_demo === true}
            />
              ) : (
                <SoleListStatsBlock
                  listId={listId}
                  serverItems={list.items}
                  isGroupView={showGroupCoordination}
                  soloVerb={list.kind === "shopping" ? "bought" : v.packedAdj}
                />
              )}
            </div>

            {/* Group-by toggle: category (the existing default) or person —
                still a local, no-round-trip switch, now part of the rail at
                desktop widths. */}
            {showPersonToggle && (
              <GroupToggle
                base={base}
                filter={filter}
                activeCategory={activeCategory}
                activeWho={activeWho}
                query={query}
                selecting={selecting}
                categoryLabel={isDinner ? "Course" : "Category"}
              />
            )}

            {/* Reuse the one live filter/search implementation in the rail;
                below lg this remains exactly where it was in the vertical
                coverage → controls → rows → composer flow. */}
            <GroupControls
              base={base}
              filter={filter}
              activeCategory={activeCategory}
              activeWho={activeWho}
              query={query}
              selecting={selecting}
              listId={listId}
              serverItems={list.items}
              showGroupCoordination={showGroupCoordination}
              stillToLabel={stillToLabel}
              categoryNames={categoryNames}
              categoryCounts={categoryCounts}
              whoEntries={whoEntries}
              showSearch={showSearch}
              canToggleSelect={canWrite && list.items.length > 0}
            />

            {/* An empty list has no rows for the composer to follow, so it
                stays before the empty-state guidance below lg and joins the
                utility rail at desktop widths. */}
            {canWrite && list.items.length === 0 && addItemFormEl}
          </>
        }
        actions={
          canWrite && list.items.length > 0 ? (
            <div className="mt-6 border-t border-hairline pt-3 lg:mt-5 lg:pt-4">
              {addItemFormEl}
              <Link
                href={`${base}/import`}
                className="mt-3 inline-block text-[13px] text-muted transition-colors hover:text-pine lg:hidden"
              >
                …or paste a whole list at once
              </Link>
              <div className="hidden lg:block">
                <PasteListLink href={`${base}/import`} className="mt-3" />
              </div>
            </div>
          ) : canWrite ? (
            <div className="hidden lg:block">
              <PasteListLink href={`${base}/import`} />
            </div>
          ) : null
        }
      >
        {list.items.length === 0 ? (
          <>
            <p className="mt-8 text-[14px] text-muted">
              {!canWrite
                ? "Nothing here yet."
                : hasTemplates
                  ? "Bring over a list you already have, or start from a ready-made one."
                  : "Bring over a list you already have, or add the first thing above."}
            </p>

            {/* The promoted empty-state import row remains in this exact
                position below lg; the desktop copy lives in the rail. */}
            {canWrite && (
              <PasteListLink href={`${base}/import`} className="mt-4 lg:hidden" />
            )}

            {/* The one screen a new trip actually lands on: create_trip makes
                a default list, so starter templates must remain available
                here rather than only on /lists/new. */}
            {canWrite && hasTemplates && showTemplatePicker && (
              <section className="mt-6">
                <p className="stencil text-faint">Or start from a template</p>
                <TemplateOptionRows
                  starter={starterTemplates}
                  mine={myTemplates}
                  shared={sharedTemplates}
                  hrefFor={templateHrefFor}
                />
              </section>
            )}
          </>
        ) : visibleItems.length === 0 ? (
          <p className="mt-8 text-[14px] text-muted">
            Nothing matches that filter.{" "}
            <Link href={base} className="text-pine underline underline-offset-2">
              Show all
            </Link>
          </p>
        ) : (
          // The list remains one linear scan column. GroupSections still
          // picks category/person from the live GroupViewProvider state.
          <GroupSections
            categorySections={categorySections}
            personSections={personSections}
            selecting={selecting}
            tripId={tripId}
            listId={listId}
            totalItemCount={list.items.length}
            base={base}
            filter={filter}
            activeCategory={activeCategory}
            activeWho={activeWho}
            query={query}
            currentMemberId={currentMemberId}
            currentMember={
              currentMember
                ? {
                    id: currentMember.id,
                    display_name: currentMember.display_name,
                    avatar_color: currentMember.avatar_color,
                  }
                : null
            }
            showGroupCoordination={showGroupCoordination}
            canWrite={canWrite}
            vocab={v}
            itemThreads={itemThreads}
            memberNames={memberNames}
            mealNames={mealNames}
            usedCategories={usedCategories}
            members={members}
            bulkUpdateItemsAction={bulkUpdateItemsAction}
            confirmBulkDeleteAction={confirmBulkDeleteAction}
            byCourse={isDinner}
            isDinner={isDinner}
          />
        )}
      </ListDesktopRailLayout>

      <div className="contents lg:block lg:max-w-[39rem]">

      {/* The list-level gear picker: the same accept_gear_suggestion bridge as
          the trip-tab "Usually brought" widget, but reachable from a specific
          list — including a solo one-list trip that redirects past the Lists
          tab. Offered only when there's something new to add; opened in place
          via ?gear=1, and accepting a row keeps the picker open (return_to)
          so you can add several in a row. */}
      {currentMember &&
        canWrite &&
        !gearOpen &&
        (shelfRows.length > 0 || crewRows.length > 0) && (
          <Link
            href={gearHref}
            className="mt-2 block text-[13px] text-muted transition-colors hover:text-pine"
          >
            …or add from your gear
          </Link>
        )}

      {currentMember && canWrite && gearOpen && (
        <section className="mt-3">
          {shelfRows.length > 0 && (
            <>
              <p className="stencil text-faint">Your gear</p>
              <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
                {shelfRows.map((g) => (
                  <GearSuggestionRow
                    key={g.id}
                    tripId={tripId}
                    personGearId={g.id}
                    memberId={currentMember.id}
                    listId={listId}
                    returnTo={gearHref}
                    label={
                      <>
                        <span className="font-medium text-ink">{g.name}</span>
                        <span className="mt-0.5 block text-[12px] text-faint">
                          {g.category ? `${g.category} · ` : ""}
                          {g.times_brought > 0
                            ? `Brought ${g.times_brought} time${g.times_brought === 1 ? "" : "s"}`
                            : "Not packed yet"}
                        </span>
                      </>
                    }
                  />
                ))}
              </div>
            </>
          )}

          {crewRows.length > 0 && (
            <>
              <p className="stencil mt-4 text-faint">Your crew usually brings</p>
              <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
                {crewRows.map((s) => (
                  <GearSuggestionRow
                    key={s.person_gear_id + s.trip_member_id}
                    tripId={tripId}
                    personGearId={s.person_gear_id}
                    memberId={currentMember.id}
                    listId={listId}
                    returnTo={gearHref}
                    label={
                      <>
                        <span className="font-medium text-ink">
                          {s.trip_member_id === currentMember.id
                            ? "You"
                            : s.display_name}
                        </span>{" "}
                        usually brings{" "}
                        <span className="text-ink">{s.name}</span>
                      </>
                    }
                  />
                ))}
              </div>
            </>
          )}

          {shelfRows.length === 0 && crewRows.length === 0 && (
            <p className="text-[13px] text-muted">
              Nothing new — everything on your shelf is already on this list.{" "}
              <Link
                href="/gear"
                className="text-pine underline underline-offset-2"
              >
                {MY_GEAR_DESTINATION.label}
              </Link>
            </p>
          )}

          <Link
            href={urlFor()}
            className="mt-3 inline-block text-[13px] text-muted transition-colors hover:text-pine"
          >
            Close
          </Link>
        </section>
      )}

      {/* Same picker as the empty-list moment, just tucked behind a link once
          there's already something here — an item you've already got tops
          up in quantity instead of getting a duplicate, so this is safe to
          reach for any time, not just at the start. */}
      {list.items.length > 0 &&
        canWrite &&
        (starterTemplates.length > 0 ||
          myTemplates.length > 0 ||
          sharedTemplates.length > 0) && (
          <div className="mt-2">
            {!showTemplatesParam && (
              <Link
                href={templatesHref}
                className="block text-[13px] text-muted transition-colors hover:text-pine"
              >
                …or add items from a template
              </Link>
            )}
            {showTemplatePicker && (
              <section className="mt-3">
                <p className="stencil text-faint">Add items from</p>
                <TemplateOptionRows
                  starter={starterTemplates}
                  mine={myTemplates}
                  shared={sharedTemplates}
                  hrefFor={templateHrefFor}
                />
              </section>
            )}
          </div>
        )}

      {list.items.length > 0 && canWrite && (
        <form
          action={saveListAsTemplateAction}
          className="mt-4 flex items-center gap-2"
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="list_id" value={listId} />
          <input
            name="name"
            required
            defaultValue={soloChecklist ? trip.name : list.name}
            aria-label="Template name"
            className="flex-1 rounded-lg border border-hairline bg-transparent px-3 py-2 text-[13px] text-muted focus:border-pine focus:bg-surface focus:outline-none"
          />
          <SubmitButton
            className="stencil shrink-0 rounded-lg border border-hairline-strong px-3 py-2 text-muted transition-colors hover:border-pine hover:text-pine"
          >
            Save as template
          </SubmitButton>
        </form>
      )}

      {/* Not offered on a personal list: the RPC refuses it (a list nobody can
          see shouldn't become a public template), so don't render a button
          whose only outcome is an error. Saving it as your *own* template is
          still fine — that stays private to you. */}
      {list.items.length > 0 && canWrite && !isPersonal && (
        <form
          action={publishListAsTemplateAction}
          className="mt-2 flex items-center gap-2"
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="list_id" value={listId} />
          <input
            name="name"
            required
            defaultValue={soloChecklist ? trip.name : list.name}
            aria-label="Template name to share"
            className="flex-1 rounded-lg border border-hairline bg-transparent px-3 py-2 text-[13px] text-muted focus:border-pine focus:bg-surface focus:outline-none"
          />
          <SubmitButton className="stencil shrink-0 rounded-lg border border-hairline-strong px-3 py-2 text-muted transition-colors hover:border-pine hover:text-pine">
            …and share it
          </SubmitButton>
        </form>
      )}

      {/* The open web is a further, separate step beyond "…and share it" —
          "public" in-app only ever meant other signed-in users, and being
          findable on Google without an account is a materially bigger
          audience that deserves its own deliberate click. Absent entirely
          until the in-app publish has happened. */}
      {publishedTemplate && canWrite && !publishedTemplate.published_to_web_at && (
        <form
          action={publishTemplateToWebAction}
          className="mt-4 rounded-xl border border-hairline bg-surface p-4"
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="template_id" value={publishedTemplate.id} />
          <input type="hidden" name="return_to" value={sheetBase} />
          <p className="text-[13.5px] font-semibold text-ink">
            Put &ldquo;{publishedTemplate.name}&rdquo; on the open web?
          </p>
          <p className="mt-1 text-[12.5px] leading-snug text-muted">
            This puts it on the open web — anyone can find it through search,
            no account needed, and it&apos;ll stay at this address even if you
            rename it later. It shows the item list and the trip&apos;s shape
            (how many people, how many nights, the season) — never who was on
            the trip or what they packed personally.
          </p>
          <SubmitButton className="stencil mt-3 rounded-lg border border-hairline-strong px-3 py-2 text-muted transition-colors hover:border-pine hover:text-pine">
            Publish to the web
          </SubmitButton>
        </form>
      )}

      {publishedTemplate?.published_to_web_at && publishedTemplate.slug && canWrite && (
        <div className="mt-4 rounded-xl border border-hairline bg-surface p-4">
          <p className="stencil text-faint">On the web</p>
          <div className="mt-2 flex items-center gap-2">
            <InviteLink
              path={`/lists/${publishedTemplate.slug}`}
              codeClassName="min-w-0 flex-1 truncate rounded-lg border border-hairline bg-canvas px-3 py-2 text-[12.5px]"
              shareTitle={publishedTemplate.name}
              shareText="A packing list from a real trip — have a look."
            />
          </div>
          <p className="mt-2 text-[12.5px] leading-snug text-faint">
            Anyone can see this page, and search engines can find it. The
            address is permanent — it won&apos;t move if you rename the
            template.
          </p>
        </div>
      )}

      {/* Opens on another household's list too, now that there's something
          to do there: read where it's got to, and ask. Every control that
          would change it is gone — see canWrite inside.

          Rendered from the trip store (ItemSheetSlot), not from `openItem`
          directly: a pushState open (SheetLink/SheetProvider) never
          re-runs this server render, so the sheet has to read the
          currently-open item from the client store instead. A direct
          load, a refresh, or a no-JS visit still computes `openItemId`
          from `searchParams` exactly as before — SheetProvider's initial
          state is seeded from that same value, so the very first paint is
          unchanged. */}
      <ItemSheetSlot
        suppressed={confirmingDelete || confirmingBulkDelete || confirmingDeleteItem}
        sheetBase={sheetBaseNoGroup}
        serverItems={list.items}
        constants={{
          tripId,
          currentMemberId,
          self: currentMember
            ? {
                id: currentMember.id,
                display_name: currentMember.display_name,
                avatar_color: currentMember.avatar_color,
              }
            : null,
          assignableMembers,
          allMembers: members,
          usedCategories,
          showGroupInfo: showGroupCoordination,
          isGroupTrip,
          listScopeLabel: ownerSubgroup?.name ?? null,
          vocab: v,
          myPersonKey,
          canWrite,
          subgroupNames: Object.fromEntries(
            subgroups.map((s) => [s.id, s.name]),
          ),
          mealNames: Object.fromEntries(meals.map((m) => [m.id, m.name])),
          isDinner,
          actorIsHost: currentMember?.role === "owner",
        }}
      />

      {openTemplate && canWrite && !confirmingDelete && !confirmingBulkDelete && (
        <TemplatePreviewSheet
          template={openTemplate}
          items={previewItems}
          existingNames={existingNames}
          tripId={tripId}
          listId={listId}
          closeHref={templateCloseHref}
        />
      )}

      {confirmingDelete && (
        <ConfirmDialog
          title={`Delete “${list.name}”?`}
          consequences={deleteConsequences}
          confirmLabel="Delete list"
          cancelHref={filter === "all" ? base : `${base}?filter=${filter}`}
          action={deleteListAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="list_id" value={listId} />
        </ConfirmDialog>
      )}

      {confirmingBulkDelete && (
        <ConfirmDialog
          title={`Delete ${bulkDeleteItems.length} item${bulkDeleteItems.length === 1 ? "" : "s"}?`}
          consequences={bulkDeleteConsequences}
          confirmLabel={`Delete ${bulkDeleteItems.length} item${bulkDeleteItems.length === 1 ? "" : "s"}`}
          cancelHref={urlFor({ select: true })}
          action={bulkUpdateItemsAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="list_id" value={listId} />
          <input type="hidden" name="return_to" value={sheetBase} />
          <input type="hidden" name="bulk" value="delete" />
          {bulkDeleteIds.map((id) => (
            <input key={id} type="hidden" name="item_ids" value={id} />
          ))}
        </ConfirmDialog>
      )}

      {confirmingDeleteItem && deleteItemTarget && (
        <ConfirmDialog
          title={deleteClaimedItemPrompt(deleteItemClaimants)}
          consequences={deleteItemConsequences}
          confirmLabel="Delete it anyway"
          cancelHref={withParam("item", deleteItemTarget.id)}
          action={deleteItemAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="list_id" value={listId} />
          <input type="hidden" name="item_id" value={deleteItemTarget.id} />
          <input type="hidden" name="return_to" value={sheetBase} />
        </ConfirmDialog>
      )}
      </div>
      </main>
    </GroupViewProvider>
    </SheetProvider>
  );
}

function TemplateOptionRows({
  starter,
  mine,
  shared = [],
  hrefFor,
}: {
  starter: ListTemplate[];
  mine: ListTemplate[];
  shared?: ListTemplate[];
  hrefFor: (templateId: string) => string;
}) {
  if (starter.length === 0 && mine.length === 0 && shared.length === 0)
    return null;
  return (
    <>
      {starter.length > 0 && (
        <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
          {starter.map((t) => (
            <Link
              key={t.id}
              href={hrefFor(t.id)}
              className="flex w-full items-center gap-3 border-b border-hairline px-4 py-3 text-left transition-colors last:border-0 hover:bg-pine-soft/40"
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
                Preview
              </span>
            </Link>
          ))}
        </div>
      )}

      {mine.length > 0 && (
        <>
          <p className="stencil mt-4 text-faint">Your templates</p>
          <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
            {mine.map((t) => (
              <Link
                key={t.id}
                href={hrefFor(t.id)}
                className="flex w-full items-center gap-3 border-b border-hairline px-4 py-3 text-left transition-colors last:border-0 hover:bg-pine-soft/40"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-ink">
                    {t.name}
                  </span>
                  <span className="block font-mono text-[11px] text-faint">
                    {t.fork_count > 0 ? `used ${t.fork_count}×` : "not used yet"}
                  </span>
                </span>
                <span className="stencil shrink-0 text-faint" aria-hidden="true">
                  Preview
                </span>
              </Link>
            ))}
          </div>
        </>
      )}

      {shared.length > 0 && (
        <>
          <p className="stencil mt-4 text-faint">Shared by others</p>
          <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
            {shared.map((t) => (
              <Link
                key={t.id}
                href={hrefFor(t.id)}
                className="flex w-full items-center gap-3 border-b border-hairline px-4 py-3 text-left transition-colors last:border-0 hover:bg-pine-soft/40"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-ink">
                    {t.name}
                  </span>
                  {templateProvenanceLine(t) && (
                    <span className="block text-[12.5px] leading-snug text-muted">
                      {templateProvenanceLine(t)}
                    </span>
                  )}
                </span>
                <span className="stencil shrink-0 text-faint" aria-hidden="true">
                  Preview
                </span>
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
