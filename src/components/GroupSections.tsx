"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ItemRow } from "@/components/ItemRow";
import { SubmitButton } from "@/components/SubmitButton";
import { TrashIcon, XIcon } from "@/components/icons";
import { listUrl } from "@/lib/list-url";
import { useGroupView } from "@/components/GroupViewProvider";
import { useTripStore } from "@/components/TripStoreProvider";
import { sortSkippedLast } from "@/lib/items";
import {
  categorySectionId,
  LONG_LIST_CATEGORY_THRESHOLD,
} from "@/lib/category-navigation";
import { applyLiveCategories, applyLiveCourses, itemMatchesQuery } from "@/lib/list-view";
import type { Thread } from "@/lib/messages";
import type { ItemWithClaims } from "@/types/models";
import type { Vocab } from "@/lib/vocab";

interface SectionData {
  key: string;
  label: string | null;
  items: ItemWithClaims[];
}

/**
 * Renders the category- or person-grouped item list, picking between two
 * already-computed section sets from `GroupViewProvider`'s live `group`
 * instead of re-fetching — the fix for the toggle feeling slow. Both
 * `categorySections` and `personSections` are cheap to compute (a pure
 * grouping over items already loaded for this render — see
 * `groupItemsByPerson` in `src/lib/items.ts`), so passing both down and
 * switching client-side costs nothing extra, unlike the round trip it
 * replaces.
 */
export function GroupSections({
  categorySections,
  personSections,
  selecting,
  tripId,
  listId,
  totalItemCount,
  base,
  filter,
  activeCategory,
  activeWho,
  query,
  currentMemberId,
  currentMember,
  showGroupCoordination,
  canWrite,
  vocab,
  itemThreads,
  memberNames,
  mealNames,
  usedCategories,
  members,
  bulkUpdateItemsAction,
  confirmBulkDeleteAction,
  byCourse = false,
  isDinner = false,
}: {
  categorySections: SectionData[];
  personSections: SectionData[];
  selecting: boolean;
  tripId: string;
  listId: string;
  totalItemCount: number;
  base: string;
  filter: "all" | "todo" | "gaps" | "charge" | "last";
  activeCategory: string | null;
  activeWho: string | null;
  query: string;
  currentMemberId: string | null;
  currentMember: {
    id: string;
    display_name: string;
    avatar_color: string | null;
  } | null;
  showGroupCoordination: boolean;
  canWrite: boolean;
  vocab: Vocab;
  itemThreads: Record<string, Thread>;
  memberNames: Record<string, string>;
  mealNames: Record<string, string>;
  usedCategories: string[];
  members: { id: string; display_name: string }[];
  bulkUpdateItemsAction: (formData: FormData) => void | Promise<void>;
  confirmBulkDeleteAction: (formData: FormData) => void | Promise<void>;
  byCourse?: boolean;
  isDinner?: boolean;
}) {
  const { group, liveQuery } = useGroupView();
  const store = useTripStore();
  // While the user is typing, filter already-rendered rows client-side
  // instead of re-running computeListViewState()/navigating — `null` means
  // no live typing yet, so the server's own `query`-filtered sections (and
  // the `query` prop here, for consistency) are used as-is.
  const effectiveQuery = liveQuery ?? query;
  // Re-sort skipped items against the trip store's live status, not just
  // the server-rendered snapshot, so a tick to Skip sinks the row to the
  // bottom of its section on the same interaction — no reload needed.
  const liveStatusById = useMemo(() => {
    const list = store.lists.find((l) => l.id === listId);
    if (!list) return null;
    return new Map(list.items.map((item) => [item.id, item.status]));
  }, [store.lists, listId]);
  // categorySections is otherwise a server-rendered snapshot — an item's
  // *section membership* was decided once, at this render, and never
  // recomputed. Every other per-item field (status, claims, ...) reaches
  // the row live via StoreItem, but a category edit through the sheet's
  // chips changes which section a row belongs under, not just a field on
  // the row itself — so without this it stays under its old category
  // until a real page reload (`wpt-category-change-not-persisting`: a
  // captain live bug report describing exactly this, on a real event).
  // Regroup live, the same way `liveStatusById` above re-sorts skipped
  // items live, rather than trusting the static `categorySections` prop.
  const liveCategoryById = useMemo(() => {
    const list = store.lists.find((l) => l.id === listId);
    if (!list) return null;
    return new Map(list.items.map((item) => [item.id, item.category]));
  }, [store.lists, listId]);
  const liveCategorySections = useMemo(() => {
    if (byCourse) {
      const list = store.lists.find((l) => l.id === listId);
      return applyLiveCourses(categorySections, list?.items ?? [], activeCategory);
    }
    if (!liveCategoryById) return categorySections;
    return applyLiveCategories(categorySections, liveCategoryById, activeCategory);
  }, [byCourse, categorySections, liveCategoryById, activeCategory, store.lists, listId]);
  const rawSections =
    group === "person" ? personSections : liveCategorySections;
  const sortedSections = useMemo(
    () =>
      liveStatusById
        ? rawSections.map((s) => ({
            ...s,
            items: sortSkippedLast(
              s.items,
              (item) => liveStatusById.get(item.id) ?? item.status,
            ),
          }))
        : rawSections,
    [rawSections, liveStatusById],
  );
  const sections = useMemo(
    () =>
      sortedSections
        .map((s) => ({
          ...s,
          items: s.items.filter((item) => itemMatchesQuery(item, effectiveQuery)),
        }))
        .filter((s) => s.items.length > 0),
    [sortedSections, effectiveQuery],
  );
  const showCategoryAffordances =
    group === "category" &&
    totalItemCount >= LONG_LIST_CATEGORY_THRESHOLD &&
    sections.length > 1 &&
    activeCategory === null &&
    activeWho === null &&
    liveQuery === null;
  const sheetBase = listUrl(base, {
    filter,
    category: activeCategory,
    who: activeWho,
    query,
    select: selecting,
    group,
  });
  const doneSelectingUrl = listUrl(base, {
    filter,
    category: activeCategory,
    who: activeWho,
    query,
    select: false,
    group,
  });

  const list =
    sections.length === 0 ? (
      // Only reachable while typing live — the page's own server-rendered
      // "Nothing matches that filter" already covers the ?q= navigation
      // case before GroupSections ever mounts.
      <p className="mt-5 text-[14px] text-muted">
        Nothing matches &ldquo;{effectiveQuery}&rdquo;.
      </p>
    ) : (
    /* Kit List: the list stops being a boxed card and becomes a ruled
       field — white still, because a list IS the object laid on the
       paper, but no outline and no radius. The heavy rule above is the
       section head; the hairline below closes the field. Rows inside
       are already hairline-divided (ItemRow.tsx), so nothing there
       changes. */
    <div className="mt-5 border-t-2 border-b border-t-ink border-b-hairline-strong bg-surface">
      {sections.map(({ key, label, items }, idx) => {
        const sectionClassName =
          idx > 0 ? "border-t border-hairline" : undefined;
        // A dinner's courses read as a menu card's headings, not as labels.
        const menuHeading = isDinner && group !== "person";
        const captionFace = menuHeading
          ? "font-display text-[18px] font-medium text-ink"
          : "stencil font-semibold text-ink";
        const captionStyle = menuHeading ? undefined : { fontSize: "0.8125rem" };
        const itemList = (
          <ul>
            {items.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                currentMemberId={currentMemberId}
                currentMember={currentMember}
                showGroupInfo={showGroupCoordination}
                groupMode={group}
                canWrite={canWrite}
                returnTo={sheetBase}
                selectable={selecting}
                vocab={vocab}
                thread={
                  showGroupCoordination ? (itemThreads[item.id] ?? null) : null
                }
                forMemberName={
                  item.for_member_id
                    ? (memberNames[item.for_member_id] ?? null)
                    : null
                }
                mealName={item.meal_id ? (mealNames[item.meal_id] ?? null) : null}
                dinnerTakeOn={isDinner}
              />
            ))}
          </ul>
        );

        if (showCategoryAffordances && label !== null) {
          return (
            <details
              key={key}
              open
              className={`group/category ${sectionClassName ?? ""}`}
            >
              <summary className="sticky top-0 z-10 cursor-pointer list-none border-b border-hairline bg-surface [&::-webkit-details-marker]:hidden">
                <h2
                  id={categorySectionId(label)}
                  className={`${captionFace} flex scroll-mt-2 items-center justify-between gap-3 px-4 py-2.5`}
                  style={captionStyle}
                >
                  <span>{label}</span>
                  <span
                    className={`${menuHeading ? "stencil " : ""}flex shrink-0 items-center gap-1 text-[11px] font-normal text-faint`}
                  >
                    <span className="group-open/category:hidden">Expand</span>
                    <span className="hidden group-open/category:inline">
                      Collapse
                    </span>
                    <span
                      aria-hidden="true"
                      className="transition-transform group-open/category:rotate-90"
                    >
                      &rsaquo;
                    </span>
                  </span>
                </h2>
              </summary>
              {itemList}
            </details>
          );
        }

        return (
          <div key={key} className={sectionClassName}>
            {label && (
              <h2
                className={`${captionFace} sticky top-0 z-10 border-b border-hairline bg-surface px-4 py-2.5`}
                style={captionStyle}
              >
                {label}
              </h2>
            )}
            {itemList}
          </div>
        );
      })}
    </div>
    );

  if (!selecting) {
    return (
      <>
        {list}
      </>
    );
  }

  return (
    <form action={bulkUpdateItemsAction}>
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="list_id" value={listId} />
      <input type="hidden" name="return_to" value={sheetBase} />
      {list}

      {/* The action bar only exists in select mode, and sticks to the
          bottom so it's reachable however far down the list you are. */}
      <div className="sticky bottom-16 z-20 mt-3 rounded-xl border border-pine/30 bg-surface p-3 shadow-[0_8px_28px_rgba(32,40,45,0.14)] sm:bottom-3">
        <div className="flex items-center justify-between gap-2">
          <p className="stencil text-faint">Do this to the ticked items</p>
          <Link
            href={doneSelectingUrl}
            aria-label="Done selecting"
            title="Done selecting"
            className="-m-1 shrink-0 p-1 text-faint hover:text-ink"
          >
            <XIcon className="h-4 w-4" />
          </Link>
        </div>

        {/* This row must come first in DOM order: pressing Enter in the
            category field implicitly submits the form's first submit
            button in tree order (HTML spec), not the nearest one visually.
            Keeping "Set category" first here means Enter in this field
            always sets the category — it can never fire a verb button
            below it instead. */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <input
            name="bulk_category"
            list="bulk-cats"
            placeholder="Category…"
            aria-label="Category for the ticked items"
            className="w-32 rounded-lg border border-hairline-strong bg-surface px-2.5 py-1.5 text-[12.5px] placeholder:text-faint focus:border-pine focus:outline-none"
          />
          <datalist id="bulk-cats">
            {usedCategories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <BulkButton value="category:">Set category</BulkButton>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          <BulkButton value="status:packed">{vocab.PackedAdj}</BulkButton>
          {/* No "back to Needed" — there's no non-destructive meaning for it
              at bulk scale (it would silently strip claims off up to 500
              items). Un-committing only ever happens through the named,
              per-item "I can't anymore" / "Remove X's" actions. */}
          <BulkButton value="to_buy:true">To buy</BulkButton>
          <BulkButton value="status:not_needed">Not this {vocab.noun}</BulkButton>
          <BulkButton value="pack_last:true">Grab last</BulkButton>
          <BulkButton value="pack_last:false">Not last</BulkButton>
          <BulkButton value="charge:needs_charge">⚡ Needs charge</BulkButton>
          <BulkButton value="charge:">No charging</BulkButton>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {members.length > 1 && (
            <>
              <span className="stencil text-faint">Belongs to</span>
              {members.map((m) => (
                <BulkButton key={m.id} value={`for_member:${m.id}`}>
                  {m.display_name}
                </BulkButton>
              ))}
              <BulkButton value="for_member:">Everyone</BulkButton>
            </>
          )}

          <SubmitButton
            formAction={confirmBulkDeleteAction}
            aria-label="Delete"
            title="Delete"
            className="ml-auto rounded-lg border border-danger/40 px-2.5 py-1.5 text-danger transition-colors hover:bg-danger-soft"
          >
            <TrashIcon className="h-4 w-4" />
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

/** One verb in the bulk bar. Submits the parent form with its own action. */
function BulkButton({
  value,
  children,
}: {
  value: string;
  children: React.ReactNode;
}) {
  return (
    <SubmitButton
      name="bulk"
      value={value}
      className="rounded-lg border border-hairline-strong px-2.5 py-1.5 text-[12.5px] font-medium text-muted transition-colors hover:border-pine hover:text-pine"
    >
      {children}
    </SubmitButton>
  );
}
