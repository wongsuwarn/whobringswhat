import { AddedItemBanner } from "@/components/AddedItemBanner";
import { AddItemQuantityAssign } from "@/components/AddItemQuantityAssign";
import { CategoryInput } from "@/components/CategoryInput";
import { DinnerDishInput } from "@/components/DinnerAddHints";
import { SubmitButton } from "@/components/SubmitButton";
import { addItemAction } from "@/app/trips/[tripId]/lists/[listId]/actions";
import { ARRIVAL_LABELS, ARRIVAL_STATES, COURSE_LABELS, DINNER_COURSES } from "@/lib/dinner";
import { DIETARY_TAG_LABELS, DIETARY_TAGS } from "@/lib/items";
import type { ItemWithClaims } from "@/types/models";

/**
 * The add-item form, shared between the full list page and the trip page's
 * inline sole-list workspace (`SoleListSection`) — one implementation so the
 * two don't drift, matching how `computeListViewState` is the one place
 * "categorize this item set" lives. `returnTo` lets `addItemAction` land back
 * on whichever page actually rendered the form, per this app's "explicit
 * return_to where the same control appears on more than one page" rule —
 * without it, an error on the trip page's inline form would redirect to the
 * full list page instead of back to where the user was.
 *
 * At narrow widths the default capture gesture is only name + Add. Category
 * and quantity stay in a native, closed-by-default Details disclosure. At
 * `sm:` a separate responsive rendering keeps the existing inline
 * name/category/qty/Add row pixel-stable. A desktop utility rail can opt back
 * into the compact disclosure at `lg:`, where the inline row would be too
 * wide; the forms never display together, so only the visible form can submit.
 * There is still no "who's bringing it"
 * choice (captain decision 2026-08-02): quick-add always self-claims at the
 * typed quantity. Handing an item to someone else or stating a real
 * group-needed target lives in the item sheet instead. See
 * AddItemQuantityAssign.tsx.
 */
export function AddItemForm({
  tripId,
  listId,
  returnTo,
  usedCategories,
  isGroupTrip,
  currentMemberId,
  addNameParam,
  addCategoryParam,
  addQuantityParam,
  addedParam,
  addedIdParam,
  addedClaimIdParam,
  className,
  compactAtLg = false,
  isDinner = false,
  addCourseParam,
  addArrivalParam,
  addContainsParam,
  addProposalParam,
  serverItems = [],
  isDemo = false,
}: {
  tripId: string;
  listId: string;
  returnTo: string;
  usedCategories: string[];
  isGroupTrip: boolean;
  currentMemberId: string | null;
  addNameParam?: string;
  addCategoryParam?: string;
  addQuantityParam?: string;
  /** Raw `?added=` — addItemAction's own success confirmation, read by
   * AddedItemBanner right below the form so it's visible without scrolling
   * on both call sites (the full list page and the trip page's inline
   * SoleListSection), regardless of how far down either page this form
   * happens to render. */
  addedParam?: string;
  /** Raw `?added_id=` — the newly-added item's id, so AddedItemBanner can
   * link its name to that item's row and scroll/flash it. */
  addedIdParam?: string;
  /** Raw `?added_claim_id=` — the id of the self-claim quick-add just made
   * (quick-add always self-claims, captain decision 2026-08-02), so
   * AddedItemBanner can offer a one-tap Undo. */
  addedClaimIdParam?: string;
  className?: string;
  /** Reuse the narrow capture composition inside a desktop utility rail,
   * while preserving the ordinary inline composition from `sm` to `lg`. */
  compactAtLg?: boolean;
  isDinner?: boolean;
  addCourseParam?: string;
  addArrivalParam?: string;
  addContainsParam?: string;
  addProposalParam?: string;
  /** A dinner's dishes, so the name field can carry the current idea. */
  serverItems?: ItemWithClaims[];
  /** The sample dinner, the only one whose name field shows an idea. */
  isDemo?: boolean;
}) {
  const formClassName =
    className ??
    "mt-6 flex flex-col rounded-xl border border-dashed border-hairline-strong p-4";

  const hiddenFields = (
    <>
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="list_id" value={listId} />
      <input type="hidden" name="return_to" value={returnTo} />
      {isDinner && <input type="hidden" name="dinner" value="1" />}
    </>
  );

  const nameInputClass =
    "mt-0.5 w-full rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none";
  const nameInput = isDinner ? (
    <DinnerDishInput
      listId={listId}
      serverItems={serverItems}
      defaultValue={addNameParam}
      isDemo={isDemo}
      className="mt-0.5 w-full rounded-lg border border-field bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
    />
  ) : (
    <input
      name="name"
      required
      defaultValue={addNameParam}
      placeholder="Add something…"
      className={nameInputClass}
    />
  );

  const courseField = isDinner ? (
    <label className="block text-[13px] text-ink">
      <span className="block text-[11px] font-normal uppercase tracking-wide text-faint">
        Course
      </span>
      <select
        name="course"
        defaultValue={addCourseParam || "main"}
        className="mt-0.5 w-full rounded-lg border border-hairline-strong bg-surface px-2 py-2 text-[14px]"
      >
        {DINNER_COURSES.map((course) => (
          <option key={course} value={course}>
            {COURSE_LABELS[course]}
          </option>
        ))}
      </select>
    </label>
  ) : null;

  const dinnerExtras = isDinner ? (
    <div className="mt-2 flex flex-col gap-2">
      <label className="text-[13px] text-ink">
        When it arrives
        <select
          name="arrival_state"
          defaultValue={addArrivalParam ?? ""}
          className="mt-0.5 w-full rounded-lg border border-hairline-strong bg-surface px-2 py-2 text-[14px]"
        >
          <option value="">Not set</option>
          {ARRIVAL_STATES.map((state) => (
            <option key={state} value={state}>
              {ARRIVAL_LABELS[state]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-[13px] text-ink">
        Contains
        <input
          name="contains_text"
          defaultValue={addContainsParam}
          placeholder="nuts, dairy"
          className="mt-0.5 w-full rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px]"
        />
      </label>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="text-[11px] uppercase tracking-wide text-faint">Dietary</legend>
        {DIETARY_TAGS.map((tag) => (
          <label key={tag} className="flex min-h-11 items-center gap-1 text-[13px]">
            <input type="checkbox" name="dietary_tag" value={tag} />
            {DIETARY_TAG_LABELS[tag]}
          </label>
        ))}
      </fieldset>
      <label className="flex min-h-11 items-center gap-2 text-[14px]">
        <input type="checkbox" name="proposal" value="1" defaultChecked={addProposalParam === "1"} />
        Propose it — nobody&apos;s bringing it yet
      </label>
    </div>
  ) : null;

  const body = (
    <>
      {/* Keep the mobile and desktop compositions as separate forms rather
          than duplicating named fields inside one form: a CSS-hidden input is
          still submitted. These wrappers are mutually exclusive, so the user
          can only submit the form they can see. */}
      <div className={compactAtLg ? "sm:hidden lg:block" : "sm:hidden"}>
        <form action={addItemAction} className={formClassName}>
          {hiddenFields}
          <div className="mt-1.5 flex items-start gap-2">
            <div className="w-0 min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-faint">
                {isDinner ? "What are you bringing?" : "Quick add"}
              </p>
              {nameInput}
            </div>
            <div className="shrink-0">
              <span
                aria-hidden="true"
                className="invisible block text-[11px] font-semibold uppercase tracking-wide"
              >
                Quick add
              </span>
              <SubmitButton className="mt-0.5 rounded-lg bg-pine px-5 py-2 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep">
                Add
              </SubmitButton>
            </div>
          </div>

          <details
            open={
              Boolean(
                addCategoryParam ||
                  addCourseParam ||
                  (addQuantityParam && addQuantityParam !== "1"),
              ) || undefined
            }
          >
            <summary className="mt-1 cursor-pointer text-[12px] font-medium text-faint marker:text-faint hover:text-ink">
              {isDinner ? "Course, portions and what's in it" : "Details"}
            </summary>
            <div className="mt-2 flex items-start gap-2">
              <div className="min-w-0 flex-1">
                {isDinner ? (
                  courseField
                ) : (
                  <>
                    <span className="block text-[11px] font-normal uppercase tracking-wide text-faint">
                      Category
                    </span>
                    <CategoryInput
                      id={`quick-add-mobile-categories-${listId}`}
                      used={usedCategories}
                      defaultValue={addCategoryParam}
                      className="mt-0.5 w-full rounded-lg border border-hairline-strong bg-surface px-2 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
                    />
                  </>
                )}
              </div>
              <AddItemQuantityAssign
                isGroupTrip={isGroupTrip}
                currentMemberId={currentMemberId}
                addQuantityParam={addQuantityParam}
                force={isDinner}
                label={isDinner ? "Serves" : "Qty"}
              />
            </div>
            {dinnerExtras}
          </details>
        </form>
      </div>

      {/* Desktop keeps the #201 composition intact: every column owns its
          [label, field] pair, including invisible matching-height spacers.
          A rail opts out at lg, where the compact form above takes over. */}
      <div className={compactAtLg ? "hidden sm:block lg:hidden" : "hidden sm:block"}>
        <form action={addItemAction} className={formClassName}>
          {hiddenFields}
          <div className="mt-1.5 flex items-start gap-2">
            <div className="w-0 min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-faint">
                {isDinner ? "What are you bringing?" : "Quick add"}
              </p>
              {nameInput}
            </div>
            <div className="w-28 shrink-0">
              {isDinner ? (
                courseField
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className="invisible block text-[11px] font-semibold uppercase tracking-wide"
                  >
                    Quick add
                  </span>
                  <CategoryInput
                    id={`quick-add-desktop-categories-${listId}`}
                    used={usedCategories}
                    defaultValue={addCategoryParam}
                    className="mt-0.5 w-full rounded-lg border border-hairline-strong bg-surface px-2 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
                  />
                </>
              )}
            </div>
            <AddItemQuantityAssign
              isGroupTrip={isGroupTrip}
              currentMemberId={currentMemberId}
              addQuantityParam={addQuantityParam}
              force={isDinner}
              label={isDinner ? "Serves" : "Qty"}
            />
            <div className="shrink-0">
              <span
                aria-hidden="true"
                className="invisible block text-[11px] font-semibold uppercase tracking-wide"
              >
                Quick add
              </span>
              <SubmitButton className="mt-0.5 rounded-lg bg-pine px-5 py-2 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep">
                Add
              </SubmitButton>
            </div>
          </div>
          {dinnerExtras}
        </form>
      </div>

      <AddedItemBanner
        key={addedParam ?? "none"}
        added={addedParam}
        addedId={addedIdParam}
        addedClaimId={addedClaimIdParam}
        returnTo={returnTo}
      />
    </>
  );

  return isDinner ? (
    <div id="add-dish" className="scroll-mt-6">
      {body}
    </div>
  ) : (
    body
  );
}
