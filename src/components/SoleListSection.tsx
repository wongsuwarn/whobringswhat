import Link from "next/link";
import { SearchIcon } from "@/components/icons";
import { GroupToggle } from "@/components/GroupToggle";
import { GroupControls } from "@/components/GroupControls";
import { GroupSections } from "@/components/GroupSections";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AddItemForm } from "@/components/AddItemForm";
import {
  bulkUpdateItemsAction,
  confirmBulkDeleteAction,
  deleteItemAction,
} from "@/app/trips/[tripId]/lists/[listId]/actions";
import { listUrl } from "@/lib/list-url";
import { deleteClaimedItemPrompt, otherClaimants } from "@/lib/items";
import { DinnerBalance } from "@/components/DinnerBalance";
import { SoleListStatsBlock } from "@/components/SoleListStatsBlock";
import { ListDesktopRailLayout } from "@/components/ListDesktopRailLayout";
import { PasteListLink } from "@/components/PasteListLink";
import type { ListViewState } from "@/lib/list-view";
import type { Thread } from "@/lib/messages";
import type { ItemWithClaims, TripMember } from "@/types/models";
import type { Vocab } from "@/lib/vocab";

/**
 * The sole-list workspace: a group trip/event with exactly one shared list
 * and no subgroups renders its items right here rather than behind a
 * drill-in — see the doc comment at this file's call site in
 * `(tabs)/page.tsx`. Grown from a plain item list into the same
 * search/filter/category-person-grouping surface the full list page
 * (`lists/[listId]/page.tsx`) offers, via the same `GroupToggle`/
 * `GroupControls`/`GroupSections` components and the shared
 * `computeListViewState` helper (`@/lib/list-view`) — the parent page
 * computes `view` once and hands it down, so "categorize this item set" has
 * exactly one implementation. The Category/Person toggle stays always
 * visible above the filter disclosure (a primary viewing mode, not filter
 * chrome); the filter chips/search/select row sit behind a closed-by-default
 * `<details>` so a mobile visitor still sees the first item immediately
 * rather than scrolling past a wall of chips.
 *
 * Add-item lives right here — the same `AddItemForm` the full list page
 * uses — but follows the rows on a non-empty list so the workspace leads with
 * coverage, finding what is still needed, and the list itself. An empty list
 * keeps it at the top because there are no rows to lead with. Paste-a-list,
 * templates and gear suggestions stay on the full list page (a separate,
 * larger "Stage 2"); the quiet `fullListHref` link beside the post-list
 * composer is this workspace's escape hatch to those.
 */
export function SoleListSection({
  listId,
  listKind,
  tripId,
  items,
  view,
  group,
  currentMemberId,
  currentMember,
  canWrite,
  vocab,
  itemThreads,
  memberNames,
  mealNames,
  members,
  usedCategories,
  confirmParam,
  bulkDeleteItemsParam,
  openItemId,
  isGroupTrip,
  addNameParam,
  addCategoryParam,
  addQuantityParam,
  addedParam,
  addedIdParam,
  addedClaimIdParam,
  prioritizeItems = false,
  isDinner = false,
  isDinnerHost = false,
  isDemo = false,
  addCourseParam,
  addArrivalParam,
  addContainsParam,
  addProposalParam,
}: {
  listId: string;
  listKind: string;
  tripId: string;
  /** Full, unfiltered items on this list — used for the summary stats and
   * the empty-list check; `view` holds the filtered/grouped subset. */
  items: ItemWithClaims[];
  view: ListViewState;
  /** The active Category/Person grouping — server-resolved from `?group=`,
   * same value `GroupViewProvider` was seeded with. */
  group: "category" | "person";
  currentMemberId: string | null;
  currentMember: {
    id: string;
    display_name: string;
    avatar_color: string | null;
  } | null;
  canWrite: boolean;
  vocab: Vocab;
  itemThreads: Record<string, Thread>;
  memberNames: Record<string, string>;
  mealNames: Record<string, string>;
  /** Every trip member, for the bulk bar's "Belongs to" buttons. */
  members: Pick<TripMember, "id" | "display_name">[];
  usedCategories: string[];
  /** Raw `?confirm=`/`?items=` — the bulk-delete confirm step's own state,
   * same shape as the full list page's inline version. */
  confirmParam?: string;
  bulkDeleteItemsParam?: string;
  /** Raw `?item=` — which item's sheet is open (or being confirmed for
   * delete), same shape as the full list page's own `openItemId`. */
  openItemId?: string;
  /** SoleListSection only renders for a group trip's single shared list, but
   * threaded explicitly rather than assumed, matching how the full list
   * page's own add-item form takes it. */
  isGroupTrip: boolean;
  /** Raw `?add_*=` — addItemAction's own retry-echo on a failed add, same
   * shape as the full list page's inline version. */
  addNameParam?: string;
  addCategoryParam?: string;
  addQuantityParam?: string;
  /** Raw `?added=`/`?added_id=`/`?added_claim_id=` — addItemAction's own
   * post-add confirmation, same shape as the full list page's inline
   * version. */
  addedParam?: string;
  addedIdParam?: string;
  addedClaimIdParam?: string;
  /** A new non-owner's first visit is list-first: the add/import tools move
   * below the rows until their first commitment. */
  prioritizeItems?: boolean;
  isDinner?: boolean;
  /** The host gets one quiet nudge when the table is lopsided. */
  isDinnerHost?: boolean;
  /** The sample dinner: the only one that shows ideas and the host nudge. */
  isDemo?: boolean;
  addCourseParam?: string;
  addArrivalParam?: string;
  addContainsParam?: string;
  addProposalParam?: string;
}) {
  const base = `/trips/${tripId}`;
  const isShopping = listKind === "shopping";
  const stillToLabel = `Still to ${isShopping ? "buy" : "pack"}`;

  // A toggle that reveals one lonely section is noise, not information —
  // same reasoning the full list page applies to its own toggle.
  const showPersonToggle = view.personSections.length > 1;

  // The one remaining route to add-item, paste-a-list, templates and gear
  // suggestions — carries the active grouping so landing on the full list
  // page doesn't silently drop back to Category.
  const fullListBase = `/trips/${tripId}/lists/${listId}`;
  const fullListHref = `${fullListBase}${group === "person" ? "?group=person" : ""}`;
  const importHref = `${fullListBase}/import`;

  const sheetBase = listUrl(base, {
    filter: view.filter,
    category: view.activeCategory,
    who: view.activeWho,
    query: view.query,
    select: view.selecting,
    group,
  });

  // A closed disclosure with nothing inside it is noise, not an affordance —
  // same gate `GroupControls`'s own chip rows apply individually, just
  // checked up front so the summary row itself doesn't render for a short,
  // one-category, one-person list with nothing to filter.
  const hasFilterChrome =
    (items.length > 0 &&
      (view.todoCount > 0 ||
        view.gapCount > 0 ||
        view.chargeCount > 0 ||
        view.lastCount > 0)) ||
    view.categoryNames.length > 1 ||
    view.whoEntries.length > 0 ||
    view.showSearch ||
    (canWrite && items.length > 0);

  // Stays open once any axis is actually in use — a plain `<details>` has no
  // memory of its own, so without this a status/category chip or a search
  // submit (each a real navigation) would silently re-collapse the very
  // controls just used. Same "opens automatically once relevant state is
  // already set" idiom as ItemSheet's own "More" disclosure.
  const hasActiveFilterState =
    view.filter !== "all" ||
    view.activeCategory !== null ||
    view.activeWho !== null ||
    view.query !== "" ||
    view.selecting;

  // The bulk-delete confirm step, same shape as the full list page's own:
  // `confirmBulkDeleteAction` redirects here with `?confirm=bulk-delete&items=…`
  // rather than deleting straight away — the one bulk edit that isn't
  // reversible by ticking the same items and picking a different verb.
  const bulkDeleteIds = (bulkDeleteItemsParam ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const bulkDeleteItems = items.filter((i) => bulkDeleteIds.includes(i.id));
  const confirmingBulkDelete =
    confirmParam === "bulk-delete" && canWrite && bulkDeleteItems.length > 0;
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

  // The single-item delete confirm step — ItemSheet's trash icon routes here
  // (via `?confirm=delete-item`) instead of submitting directly whenever
  // someone else has claimed the item, same shape as the full list page's
  // own version (`lists/[listId]/page.tsx`). Re-checks server-side rather
  // than trusting the link that got here — the item, or its last other
  // claim, may have changed between opening the sheet and confirming.
  const deleteItemTarget = items.find((i) => i.id === openItemId) ?? null;
  const deleteItemClaimants = deleteItemTarget
    ? otherClaimants(deleteItemTarget, currentMemberId)
    : [];
  const confirmingDeleteItem =
    confirmParam === "delete-item" &&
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

  const addItemForm = canWrite ? (
    <AddItemForm
      tripId={tripId}
      listId={listId}
      returnTo={base}
      usedCategories={usedCategories}
      isGroupTrip={isGroupTrip}
      currentMemberId={currentMemberId}
      addNameParam={addNameParam}
      addCategoryParam={addCategoryParam}
      addQuantityParam={addQuantityParam}
      addedParam={addedParam}
      addedIdParam={addedIdParam}
      addedClaimIdParam={addedClaimIdParam}
      className={
        isDinner
          ? "mt-3 flex flex-col border border-hairline-strong bg-surface p-3"
          : "mt-3 flex flex-col rounded-xl border border-dashed border-hairline-strong p-3"
      }
      compactAtLg
      isDinner={isDinner}
      isDemo={isDemo}
      serverItems={items}
      addCourseParam={addCourseParam}
      addArrivalParam={addArrivalParam}
      addContainsParam={addContainsParam}
      addProposalParam={addProposalParam}
    />
  ) : null;

  return (
    <section className="lg:relative lg:left-1/2 lg:w-[calc(100vw-3rem)] lg:max-w-[69rem] lg:-translate-x-1/2">
      <ListDesktopRailLayout
        tools={
          <>
            {isDinner ? (
              <DinnerBalance
                tripId={tripId}
                listId={listId}
                serverItems={items}
                ideaPath={base}
                canWrite={canWrite}
                isHost={isDinnerHost}
                isDemo={isDemo}
              />
            ) : (
              <SoleListStatsBlock
                listId={listId}
                serverItems={items}
                isGroupView={isGroupTrip}
                soloVerb={isShopping ? "bought" : vocab.packedAdj}
              />
            )}

            {!prioritizeItems && items.length === 0 && addItemForm}

            {items.length > 0 && showPersonToggle && (
              <GroupToggle
                base={base}
                filter={view.filter}
                activeCategory={view.activeCategory}
                activeWho={view.activeWho}
                query={view.query}
                selecting={view.selecting}
                categoryLabel={isDinner ? "Course" : "Category"}
              />
            )}

            {/* Mobile keeps the native closed-by-default disclosure. Desktop
                renders that same GroupControls component directly in the rail;
                the responsive wrappers are mutually exclusive, so controls
                never appear twice at one width. */}
            {items.length > 0 && hasFilterChrome && (
              <>
                <details
                  className="group mt-3 lg:hidden"
                  open={hasActiveFilterState || undefined}
                >
                  <summary
                    className="flex cursor-pointer list-none items-center gap-2 text-[13px] text-muted transition-colors hover:text-ink [&::-webkit-details-marker]:hidden"
                    aria-label="Search, filter and bulk-edit this list"
                  >
                    <SearchIcon className="h-4 w-4" />
                    <span>Search &amp; filter</span>
                    <span
                      aria-hidden="true"
                      className="transition-transform group-open:rotate-90"
                    >
                      &rsaquo;
                    </span>
                  </summary>
                  <div className="mt-3">
                    <SoleListGroupControls
                      base={base}
                      view={view}
                      listId={listId}
                      items={items}
                      stillToLabel={stillToLabel}
                      canWrite={canWrite}
                    />
                  </div>
                </details>
                <div className="hidden lg:block">
                  <SoleListGroupControls
                    base={base}
                    view={view}
                    listId={listId}
                    items={items}
                    stillToLabel={stillToLabel}
                    canWrite={canWrite}
                  />
                </div>
              </>
            )}
          </>
        }
        actions={
          items.length > 0 ? (
            <div className="mt-6 border-t border-hairline pt-3 lg:mt-5 lg:pt-4">
              {addItemForm}
              <Link
                href={fullListHref}
                className="mt-3 inline-block text-[13px] text-muted transition-colors hover:text-pine lg:hidden"
              >
                {isDinner ? "Paste a menu & more →" : "Templates, paste a list & more →"}
              </Link>
              <div className="hidden lg:block">
                {canWrite && <PasteListLink href={importHref} className="mt-3" />}
                <Link
                  href={fullListHref}
                  className="mt-3 inline-block text-[13px] text-muted transition-colors hover:text-pine"
                >
                  {isDinner
                    ? canWrite
                      ? "More ways to add dishes →"
                      : "Open the full menu →"
                    : canWrite
                      ? "Templates, gear & more →"
                      : "Open the full list →"}
                </Link>
              </div>
            </div>
          ) : canWrite ? (
            <div className="hidden lg:block">
              <PasteListLink href={importHref} />
            </div>
          ) : null
        }
      >
        {items.length === 0 ? (
          isDinner ? (
            <p className="mt-3 text-[13.5px] text-muted">
              {canWrite ? (
                <>
                  Nothing on the menu yet. Already have one written down?{" "}
                  <Link
                    href={importHref}
                    className="font-medium text-pine underline-offset-2 hover:underline"
                  >
                    Paste it in
                  </Link>
                  .
                </>
              ) : (
                "Nothing on the menu yet."
              )}
            </p>
          ) : canWrite ? (
            <p className="mt-3 text-[13.5px] text-muted">
              Or{" "}
              <Link
                href={fullListHref}
                className="font-medium text-pine underline-offset-2 hover:underline"
              >
                start from a template
              </Link>
              .
            </p>
          ) : (
            <p className="mt-3 text-[13.5px] text-muted">Nothing on it yet.</p>
          )
        ) : view.visibleItems.length === 0 ? (
          <p className="mt-8 text-[14px] text-muted">
            Nothing matches that filter.{" "}
            <Link href={base} className="text-pine underline underline-offset-2">
              Show all
            </Link>
          </p>
        ) : (
          // The item list remains one linear scan column; only the surrounding
          // workspace gains the utility rail.
          <GroupSections
            categorySections={view.categorySections}
            personSections={view.personSections}
            selecting={view.selecting}
            tripId={tripId}
            listId={listId}
            totalItemCount={items.length}
            base={base}
            filter={view.filter}
            activeCategory={view.activeCategory}
            activeWho={view.activeWho}
            query={view.query}
            currentMemberId={currentMemberId}
            currentMember={currentMember}
            showGroupCoordination
            canWrite={canWrite}
            vocab={vocab}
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

      {confirmingBulkDelete && (
        <ConfirmDialog
          title={`Delete ${bulkDeleteItems.length} item${bulkDeleteItems.length === 1 ? "" : "s"}?`}
          consequences={bulkDeleteConsequences}
          confirmLabel={`Delete ${bulkDeleteItems.length} item${bulkDeleteItems.length === 1 ? "" : "s"}`}
          cancelHref={listUrl(base, {
            filter: view.filter,
            category: view.activeCategory,
            who: view.activeWho,
            query: view.query,
            select: true,
            group,
          })}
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
          cancelHref={`${sheetBase}${sheetBase.includes("?") ? "&" : "?"}item=${deleteItemTarget.id}`}
          action={deleteItemAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="list_id" value={listId} />
          <input type="hidden" name="item_id" value={deleteItemTarget.id} />
          <input type="hidden" name="return_to" value={sheetBase} />
        </ConfirmDialog>
      )}
    </section>
  );
}

/** One prop bundle for the mutually-exclusive mobile disclosure and desktop
 * rail renderings above. The filtering behavior remains GroupControls' one
 * implementation. */
function SoleListGroupControls({
  base,
  view,
  listId,
  items,
  stillToLabel,
  canWrite,
}: {
  base: string;
  view: ListViewState;
  listId: string;
  items: ItemWithClaims[];
  stillToLabel: string;
  canWrite: boolean;
}) {
  return (
    <GroupControls
      base={base}
      filter={view.filter}
      activeCategory={view.activeCategory}
      activeWho={view.activeWho}
      query={view.query}
      selecting={view.selecting}
      listId={listId}
      serverItems={items}
      showGroupCoordination
      stillToLabel={stillToLabel}
      categoryNames={view.categoryNames}
      categoryCounts={view.categoryCounts}
      whoEntries={view.whoEntries}
      showSearch={view.showSearch}
      canToggleSelect={canWrite && items.length > 0}
    />
  );
}
