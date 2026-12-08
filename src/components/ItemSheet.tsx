import Link from "next/link";
import type { ItemWithClaims, TripMember } from "@/types/models";
import type { Vocab } from "@/lib/vocab";
import {
  acceptOfferAction,
  adjustItemQuantityNeededAction,
  assignItemAction,
  claimItemAction,
  confirmProvisionalClaimAction,
  convertClaimKindAction,
  deleteItemAction,
  setChargeStateAction,
  setClaimQuantityAction,
  setItemArrivalAction,
  setItemCategoryAction,
  setItemContainsAction,
  setItemCourseAction,
  setItemBorrowedFromAction,
  setItemDietaryTagsAction,
  setItemForAction,
  setItemGearAction,
  setItemGearPhotoAction,
  setItemPhotoAction,
  setItemQuantityNeededAction,
  setItemQuantityUnsetAction,
  setItemStatusAction,
  setItemToBuyAction,
  setPackLastAction,
  unclaimItemAction,
} from "@/app/trips/[tripId]/lists/[listId]/actions";
import { categorySuggestions } from "@/lib/categories";
import {
  ARRIVAL_LABELS,
  ARRIVAL_STATES,
  COURSE_LABELS,
  DINNER_COURSES,
  dinnerContentRights,
} from "@/lib/dinner";
import {
  DIETARY_TAGS,
  DIETARY_TAG_COLORS,
  DIETARY_TAG_LABELS,
  formatChangeAttribution,
  isFoodCategory,
  isFullyCovered,
  isNotableChangeAttribution,
  itemHasGap,
  itemProgress,
  otherClaimants,
} from "@/lib/items";
import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/SubmitButton";
import { EnhancedForm } from "@/components/EnhancedForm";
import type { SelfMember } from "@/components/TripStoreProvider";
import { GearPhotoUpload } from "@/components/GearPhotoUpload";
import { ItemPhotoUpload } from "@/components/ItemPhotoUpload";
import { MessageThread } from "@/components/MessageThread";
import {
  DairyFreeIcon,
  GlutenFreeIcon,
  HalalIcon,
  KosherIcon,
  NutFreeIcon,
  TrashIcon,
  VeganIcon,
  VegetarianIcon,
} from "@/components/icons";
import { SheetCloseLink } from "@/components/SheetCloseLink";
import { ItemTitleEditor } from "@/components/ItemTitleEditor";
import type { Thread } from "@/lib/messages";

const DIETARY_TAG_ICONS: Record<
  (typeof DIETARY_TAGS)[number],
  (props: {
    className?: string;
    style?: React.CSSProperties;
  }) => React.ReactElement
> = {
  vegan: VeganIcon,
  vegetarian: VegetarianIcon,
  "nut-free": NutFreeIcon,
  "dairy-free": DairyFreeIcon,
  "gluten-free": GlutenFreeIcon,
  halal: HalalIcon,
  kosher: KosherIcon,
};

/**
 * Everything you can do to one item, in one place.
 *
 * Driven by a `?item=<id>` query param rather than client state: each action
 * inside is a server-action form that redirects back to this same URL, so the
 * sheet stays open across edits, survives a refresh, and is linkable — with
 * no client JavaScript, matching the rest of the app.
 *
 * Bottom sheet on phones (thumb reach), right-hand panel on desktop (keeps
 * the list visible while you work).
 */

/**
 * An unset `quantity_needed` has no target to derive an option range from
 * (`qtyOptions(needed)` below can't run off a null), so a quantity selector
 * offered on an unset item picks from this fixed small range instead — a
 * sensible "how many, roughly" spread rather than an attempt to guess a
 * target that was deliberately left unset.
 */
const UNSET_QUANTITY_RANGE = 10;

/**
 * Needed → Committed → Packed, one progression, one control
 * (data/wpt-item-status-progression-redesign/report.md). Purely
 * presentational — every actual transition below it is a real
 * `<form action={serverAction}>`, never a tap on the rail itself: forward
 * transitions are additive (insert a claim, set packed), backward
 * transitions are destructive (delete somebody's claim), so this can never
 * be a symmetric segmented control where any rung is one tap away — that's
 * exactly the shape that produced the bug this replaces (report §2.3/§2.4).
 */
function Rail({
  stage,
  partial,
  rungs,
}: {
  stage: number;
  partial: boolean;
  rungs: string[];
}) {
  const n = rungs.length;
  return (
    <div>
      <div className="flex items-center">
        {rungs.map((_, i) => {
          const rungNum = i + 1;
          const filled = rungNum < stage || (rungNum === stage && !partial);
          const isPartial = rungNum === stage && partial;
          return (
            <div key={i} className="flex flex-1 items-center last:flex-none">
              <span
                aria-hidden="true"
                className={`h-3.5 w-3.5 shrink-0 rounded-full ${
                  filled
                    ? "bg-ok"
                    : isPartial
                      ? "border-2 border-ok bg-ok-soft"
                      : "border-2 border-hairline-strong bg-surface"
                }`}
              />
              {i < n - 1 && (
                <span
                  aria-hidden="true"
                  className={`mx-1 h-0.5 flex-1 ${
                    rungNum < stage ? "bg-ok" : "bg-hairline-strong"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex">
        {rungs.map((label, i) => (
          <span
            key={i}
            className={`flex-1 text-[11.5px] leading-tight ${
              i === 0
                ? "text-left"
                : i === n - 1
                  ? "pr-0.5 text-right"
                  : "text-center"
            } ${i + 1 <= stage ? "text-ink" : "text-faint"}`}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The title line's `need N` badge, made editable (report §7.2). Two
 * separate `<form>` submits — one per direction — rather than a single
 * number input, so it works with JS off and each tap is a discrete,
 * bounded, autosave-safe change (unlike the free-text "+ New" category box,
 * which AGENTS.md deliberately keeps behind an explicit Save).
 *
 * Visually distinct from the claim-quantity dropdown below it in the
 * branch row (report §7.4) — a stepper for the group-owned total, a select
 * for your own share — so the two numbers don't read as the same control.
 */
function QuantityStepper({
  itemId,
  itemName,
  needed,
  committed,
  self,
  hidden,
}: {
  itemId: string;
  itemName: string;
  needed: number;
  committed: number;
  self: SelfMember | null;
  hidden: React.ReactNode;
}) {
  // `update_item` has no check that quantity_needed >= sum(quantity_claimed)
  // (report §7.2) — clamp the "−" button at the floor rather than letting an
  // over-shrink silently read as fully covered (itemHasGap only tests
  // committed < needed; QuantityMeter iterates Math.min(needed, 8)).
  const floor = Math.max(1, committed);
  const canDecrease = needed > floor;
  const decreaseReason = canDecrease
    ? "One fewer needed"
    : committed > 0
      ? `Can't go below ${committed} — already committed`
      : "Need at least 1";

  return (
    <span className="ml-2 inline-flex items-center gap-1.5 align-middle">
      <EnhancedForm
        action={adjustItemQuantityNeededAction}
        intent={{
          kind: "quantity_delta",
          itemId,
          delta: -1,
          label: `need ${needed - 1}`,
        }}
        self={self}
        className="flex"
      >
        {hidden}
        <input type="hidden" name="delta" value={-1} />
        <SubmitButton
          disabled={!canDecrease}
          aria-label={decreaseReason}
          title={decreaseReason}
          className="flex h-5 w-5 items-center justify-center rounded-full border border-hairline-strong text-[13px] leading-none text-muted transition-colors hover:border-pine hover:text-pine disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-hairline-strong disabled:hover:text-muted"
        >
          −
        </SubmitButton>
      </EnhancedForm>
      <span className="stencil text-faint">need {needed}</span>
      <EnhancedForm
        action={adjustItemQuantityNeededAction}
        intent={{
          kind: "quantity_delta",
          itemId,
          delta: 1,
          label: `need ${needed + 1}`,
        }}
        self={self}
        className="flex"
      >
        {hidden}
        <input type="hidden" name="delta" value={1} />
        <SubmitButton
          aria-label="One more needed"
          title="One more needed"
          className="flex h-5 w-5 items-center justify-center rounded-full border border-hairline-strong text-[13px] leading-none text-muted transition-colors hover:border-pine hover:text-pine"
        >
          +
        </SubmitButton>
      </EnhancedForm>
      {/* A distinct toggle, not the "−" button above — that floors at the
          committed count and means something else entirely. */}
      <EnhancedForm
        action={setItemQuantityUnsetAction}
        intent={{
          kind: "quantity_unset",
          itemId,
          label: `${itemName} — not sure how many`,
        }}
        self={self}
        className="flex"
      >
        {hidden}
        <SubmitButton className="text-[11px] text-faint underline underline-offset-2 hover:text-ink">
          Not sure how many
        </SubmitButton>
      </EnhancedForm>
    </span>
  );
}

/**
 * The unset ("not sure how many") counterpart to `QuantityStepper` — no
 * stepper to draw (there's no target to step around), just the state and a
 * way back. "Set a number" seeds a starting point rather than leaving the
 * new stepper at a bare "need 1" that ignores what's already committed —
 * `Math.max(1, committed)` is the same floor the stepper's own "−" button
 * already enforces.
 */
function UnsetQuantityControl({
  itemId,
  committed,
  self,
  hidden,
}: {
  itemId: string;
  committed: number;
  self: SelfMember | null;
  hidden: React.ReactNode;
}) {
  const suggested = Math.max(1, committed);
  return (
    <span className="ml-2 inline-flex items-center gap-1.5 align-middle">
      <span className="stencil text-faint">not sure how many</span>
      <EnhancedForm
        action={setItemQuantityNeededAction}
        intent={{
          kind: "quantity",
          itemId,
          value: String(suggested),
          label: `need ${suggested}`,
        }}
        self={self}
        className="flex"
      >
        {hidden}
        <input type="hidden" name="quantity_needed" value={suggested} />
        <SubmitButton className="text-[11px] font-medium text-pine hover:text-pine-deep">
          Set a number
        </SubmitButton>
      </EnhancedForm>
    </span>
  );
}

export function ItemSheet({
  item,
  tripId,
  listId,
  currentMemberId,
  self,
  assignableMembers,
  allMembers,
  usedCategories,
  showGroupInfo,
  isGroupTrip,
  closeHref,
  returnTo,
  listScopeLabel,
  vocab,
  myPersonKey,
  canWrite,
  thread,
  householdName,
  mealName = null,
  editingName,
  editItemHref,
  isDinner = false,
  actorIsHost = false,
}: {
  item: ItemWithClaims;
  tripId: string;
  listId: string;
  currentMemberId: string | null;
  /** This viewer's own trip-member identity — needed by `EnhancedForm` to
   * paint the optimistic "packing implies claiming" claim chip on the
   * status pills. */
  self: SelfMember | null;
  assignableMembers: Pick<TripMember, "id" | "display_name" | "avatar_color">[];
  /** Everyone on the trip, dependents included — items can be *for* them. */
  allMembers: Pick<TripMember, "id" | "display_name">[];
  usedCategories: string[];
  showGroupInfo: boolean;
  /**
   * True on any trip with more than one packer (AGENTS.md "Group-ness
   * counts packers, not bodies") — distinct from `showGroupInfo`, which is
   * also false on a personal list within a group trip. Used only to hide
   * the "I can't anymore" unclaim link on a genuinely solo trip (captain
   * decision, 2026-08-02, adversarial UX audit F-05): a personal list on a
   * group trip must keep that control, so `showGroupInfo` alone can't
   * distinguish the two false cases.
   */
  isGroupTrip: boolean;
  /** URL with ?item removed. */
  closeHref: string;
  /** URL with ?item still set, so actions land back on the open sheet. */
  returnTo: string;
  /** e.g. "Simon & Priya" — who this list belongs to, or null for everyone. */
  listScopeLabel: string | null;
  /** This outing's nouns and verbs — "trip"/"pack" vs "event"/"bring". */
  vocab: Vocab;
  /** The viewer's own cross-trip gear identity — needed for the upload path prefix. */
  myPersonKey: string | null;
  /**
   * False on another household's list. The sheet still opens — you can read
   * where the item has got to and ask about it — but every control that would
   * change it is gone. The database enforces the same rule; this only keeps
   * us from offering something that would fail.
   */
  canWrite: boolean;
  /** The conversation about this item. Group trips only. */
  thread: Thread | null;
  /** Resolves a member's household for a message byline. */
  householdName?: (subgroupId: string | null) => string | null;
  /** Which meal put this on the list, when it hopped here from one. */
  mealName?: string | null;
  /** Whether this item's name/notes editor (`ItemTitleEditor`) is the one
   * currently open — URL-driven (`?edit_item=<id>`, `SheetProvider`'s
   * `editingItemId`), computed by `ItemSheetSlot`/the page rather than
   * local state, so the form has a real no-JS/direct-load path now that
   * there's no standalone `/edit` page to fall back to. */
  editingName: boolean;
  /** `returnTo` with `&edit_item=<id>` appended — opens the editor. */
  editItemHref: string;
  /** Dinner content rights. Camping leaves both false and keeps canWrite. */
  isDinner?: boolean;
  actorIsHost?: boolean;
}) {
  const contentRights = dinnerContentRights(
    isDinner,
    currentMemberId ? { memberId: currentMemberId, isHost: actorIsHost } : null,
    {
      createdBy: item.created_by,
      claims: item.claims.map((claim) => ({
        memberId: claim.trip_member_id,
        quantity: claim.quantity_claimed,
        kind: claim.kind,
        provisional: claim.provisional,
      })),
    },
  );
  const canEditContent = contentRights ? contentRights.edit : canWrite;
  const canDeleteContent = contentRights ? contentRights.delete : canWrite;
  const myClaim = item.claims.find((c) => c.trip_member_id === currentMemberId);
  const otherOffers = item.claims.filter(
    (c) => c.kind === "offer" && c.trip_member_id !== currentMemberId,
  );
  // Deleting an item someone else has claimed (commitment or offer) isn't
  // reversible by re-ticking, same reasoning bulk-delete and whole-list
  // delete already get a confirm step for — an unclaimed item, or one only
  // the actor themselves claimed, still deletes in one click (AGENTS.md).
  const itemOtherClaimants = otherClaimants(item, currentMemberId);
  const deleteConfirmHref = `${returnTo}${returnTo.includes("?") ? "&" : "?"}confirm=delete-item`;
  const commitments = item.claims.filter((c) => c.kind === "assigned");
  // Quiet per-item change attribution (migration 0118, F-15) — only when
  // it's a genuinely new fact (not the creator or a current claimant
  // editing their own thing), and only when we can actually resolve the
  // editor's (masking-aware) name from `allMembers`.
  const changer = item.last_changed_by
    ? allMembers.find((m) => m.id === item.last_changed_by)
    : undefined;
  const changeAttribution =
    changer && isNotableChangeAttribution(item, item.claims)
      ? formatChangeAttribution(item, changer.display_name)
      : null;
  const categories = categorySuggestions(usedCategories);
  const { committed, needed } = itemProgress(item);
  const short = needed === null ? 1 : Math.max(needed - committed, 1);
  // Unset quantity has no target to close, so the default "I'll bring it"
  // claim is just one — the same default a first-ever commitment on it
  // already gets in ItemRow's QuickClaimButton.
  const claimQuantity = needed === null ? 1 : Math.min(short, needed);
  const fullyCovered = isFullyCovered(item);

  const qtyOptions = (max: number) =>
    Array.from({ length: Math.max(max, 1) }, (_, i) => i + 1);
  // A quantity choice is worth offering whenever there's more than one
  // plausible answer: a numeric target above 1, or no target at all (an
  // unset item can't rule out "I'll bring 2" just because nobody's said how
  // many are needed — Picnic-blanket case, captain decision 2026-08-01).
  const showQtyChoice = needed === null || needed > 1;
  const qtyMax = needed ?? UNSET_QUANTITY_RANGE;

  const hidden = (
    <>
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="list_id" value={listId} />
      <input type="hidden" name="item_id" value={item.id} />
      <input type="hidden" name="return_to" value={returnTo} />
    </>
  );

  const isPacked = item.status === "packed";
  const isSkipped = item.status === "not_needed";
  const mineIsTheCommitment = myClaim?.kind === "assigned";

  // Derived from claims, never from the enum alone (report §3) — the
  // load-bearing rule of the redesign. Reading "committed" off
  // `item.status === "claimed"` would inherit whatever drift already exists
  // between `status` and `item_claims` in live data (report §2.3); deriving
  // from claims is correct even on a row where that drift has already
  // happened, with no data migration, and is what makes this agree with
  // `ItemRow.tsx`'s own `committedByOther`.
  const stage = isPacked ? 3 : commitments.length > 0 ? 2 : 1;
  // A numeric-target item can be packed by its claimant while only partially
  // committed ("need 4, 2 covered, claimant packs their 2") — the remaining
  // 2 stay an open gap even though the item itself now reads "Packed"
  // (captain decision 2026-08-02, F-12). `itemHasGap` already carries this
  // for stage 2; extending `partial` to stage 3 reuses the rail's existing
  // hollow-ring treatment and rung 2's "N of M covered" caption (below)
  // rather than letting the last rung claim a solid, fully-settled fill.
  const partial = (stage === 2 || stage === 3) && itemHasGap(item);
  const otherCommitters = commitments.filter(
    (c) => c.trip_member_id !== currentMemberId,
  );
  const soleOtherCommitter =
    otherCommitters.length === 1 ? otherCommitters[0] : null;

  // Rung 2's caption carries the whole of stage 2's state — replacing the
  // old highlighted "You're bringing it" box, not just labelling the rail.
  const commitmentCaption = partial
    ? `${committed} of ${needed} covered`
    : mineIsTheCommitment
      ? `You're bringing ${myClaim!.quantity_claimed > 1 ? myClaim!.quantity_claimed : "it"}`
      : `${soleOtherCommitter?.member.display_name ?? "Covered"}'s bringing it`;

  // Solo: two rungs, no claim vocabulary at all — stage 2 (Committed) is
  // meaningless with one packer, so both `unclaimed` and `claimed` collapse
  // onto the same "still to pack" rung (mirrors ItemRow.tsx's own §2.6 fix).
  //
  // Rung 2's label is only the dynamic caption once something's actually
  // been committed (`stage >= 2`) — at stage 1 there's no claimant to name,
  // so it falls back to the same plain-noun style as "Needed"/"Packed"
  // rather than a caption built from an empty commitment list.
  const rungs = showGroupInfo
    ? ["Needed", stage >= 2 ? commitmentCaption : "Committed", vocab.PackedAdj]
    : [`Still to ${vocab.packVerb}`, vocab.PackedAdj];
  const railStage = showGroupInfo ? stage : isPacked ? 2 : 1;

  // Still needs buying — an orthogonal flag (0098/D1), a branch-row toggle
  // rather than a rung: it works identically whether or not anyone's
  // committed yet, which is exactly why it can't be one of the rail's states.
  const toBuyToggle = (
    <EnhancedForm
      action={setItemToBuyAction}
      intent={{
        kind: "to_buy",
        itemId: item.id,
        value: item.to_buy ? "false" : "true",
        label: `${item.name} — ${item.to_buy ? "no longer need to buy it" : "still need to buy it"}`,
      }}
      self={self}
      className="flex"
    >
      {hidden}
      <input type="hidden" name="to_buy" value={item.to_buy ? "false" : "true"} />
      <SubmitButton
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] transition-colors ${
          item.to_buy
            ? "border-amber-line bg-amber-soft text-amber-deep"
            : "border-dashed border-hairline-strong text-muted hover:border-pine hover:text-pine"
        }`}
      >
        {item.to_buy ? "Still to buy" : "Still need to buy it?"}
      </SubmitButton>
    </EnhancedForm>
  );

  // The core question, asked once, with one control that teaches the whole
  // journey: Needed → Committed → Packed. Replaces both the old 4-way status
  // toggle and the separate "Who's covering it?" section — see the redesign
  // report for the full reasoning. Read-only viewers (`!canWrite`) get the
  // rail with no controls: the rail's caption already answers "where has
  // this got to", which used to take a whole paragraph.
  const progressionSection = isSkipped ? (
    <section className="flex flex-col gap-1.5">
      <p className="stencil text-faint">Where&apos;s it got to?</p>
      <p className="text-[13.5px] leading-relaxed text-faint">
        Not needed this {vocab.noun}.
      </p>
    </section>
  ) : (
    <section className="flex flex-col gap-3">
      <p className="stencil text-faint">Where&apos;s it got to?</p>

      <Rail stage={railStage} partial={showGroupInfo && partial} rungs={rungs} />

      {/* Solo: the primary is always the tick — there's no Committed rung
          to pass through. */}
      {canWrite && !showGroupInfo && (
        <EnhancedForm
          action={setItemStatusAction}
          intent={{
            kind: "status",
            itemId: item.id,
            value: isPacked ? "claimed" : "packed",
            label: `${item.name} — ${isPacked ? `not ${vocab.packedAdj}` : vocab.packedAdj}`,
          }}
          self={self}
        >
          {hidden}
          <input
            type="hidden"
            name="status"
            value={isPacked ? "claimed" : "packed"}
          />
          <SubmitButton
            className={
              isPacked
                ? "text-[12.5px] text-faint underline underline-offset-2 hover:text-ink"
                : "w-full rounded-lg bg-pine px-3 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep"
            }
          >
            {isPacked ? `Not ${vocab.packedAdj} yet` : `Mark it ${vocab.packedAdj}`}
          </SubmitButton>
        </EnhancedForm>
      )}

      {/* Group, nothing on it yet: "I'll bring it" is reachable at stage 1
          AND at stage 2 when the viewer holds no commitment of their own —
          softened to outline once fully covered. Gating this on stage 1
          alone would make a second commitment on a covered item impossible
          except by picking yourself out of the "hand it to" grid. */}
      {canWrite && showGroupInfo && !myClaim && (
        <div className="flex gap-2">
          <EnhancedForm
            action={claimItemAction}
            intent={{
              kind: "claim",
              itemId: item.id,
              claimKind: "assigned",
              quantity: claimQuantity,
              label: `${item.name} — I'll bring it`,
            }}
            self={self}
            className="flex flex-1 gap-1.5"
          >
            {hidden}
            <input type="hidden" name="kind" value="assigned" />
            {showQtyChoice && (
              <select
                name="quantity"
                defaultValue={claimQuantity}
                aria-label="How many will you bring?"
                className="rounded-lg border border-hairline-strong bg-surface px-1.5 text-[14px] focus:border-pine focus:outline-none"
              >
                {qtyOptions(qtyMax).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            )}
            <SubmitButton
              className={
                fullyCovered
                  ? "w-full flex-1 rounded-lg border border-pine px-3 py-2.5 text-[14px] font-medium text-pine transition-colors hover:bg-pine-soft"
                  : "w-full flex-1 rounded-lg bg-pine px-3 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep"
              }
            >
              I&apos;ll bring {needed !== null && needed > 1 ? "them" : "it"}
              {fullyCovered ? " too" : ""}
            </SubmitButton>
          </EnhancedForm>
          <EnhancedForm
            action={claimItemAction}
            intent={{
              kind: "claim",
              itemId: item.id,
              claimKind: "offer",
              quantity: 1,
              label: `${item.name} — I have a spare`,
            }}
            self={self}
            className="flex flex-1"
          >
            {hidden}
            <input type="hidden" name="kind" value="offer" />
            <SubmitButton className="w-full rounded-lg border border-dashed border-hairline-strong px-3 py-2.5 text-[14px] text-muted transition-colors hover:border-pine hover:text-pine">
              I have a spare
            </SubmitButton>
          </EnhancedForm>
        </div>
      )}

      {/* Committed, by you: the one advance control this state had none of
          before (report §2.2). */}
      {canWrite && showGroupInfo && stage === 2 && mineIsTheCommitment && (
        <EnhancedForm
          action={setItemStatusAction}
          intent={{
            kind: "status",
            itemId: item.id,
            value: "packed",
            label: `${item.name} — ${vocab.PackedAdj}`,
          }}
          self={self}
        >
          {hidden}
          <input type="hidden" name="status" value="packed" />
          <SubmitButton className="w-full rounded-lg bg-pine px-3 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep">
            Mark it {vocab.packedAdj}
          </SubmitButton>
        </EnhancedForm>
      )}
      {/* Committed, by someone else: deliberately NO primary button here —
          the §2.4 fix and D3. A non-claimant who wants to pack it presses
          "I'll bring it too" above first, matching the rule ItemRow.tsx
          already enforces for the row's own tick control. */}

      {/* Packed, by you: the quiet named undo, not a silent toggle (D2) —
          writes `claimed`, the same value the row's own untick writes. */}
      {canWrite && showGroupInfo && stage === 3 && mineIsTheCommitment && (
        <EnhancedForm
          action={setItemStatusAction}
          intent={{
            kind: "status",
            itemId: item.id,
            value: "claimed",
            label: `${item.name} — not ${vocab.packedAdj} yet`,
          }}
          self={self}
        >
          {hidden}
          <input type="hidden" name="status" value="claimed" />
          <SubmitButton className="text-[12.5px] text-faint underline underline-offset-2 hover:text-ink">
            Not {vocab.packedAdj} yet
          </SubmitButton>
        </EnhancedForm>
      )}

      {/* Branches — subordinate, never peers of the primary above. Every
          one of these existed in the old "Who's covering it?" section and
          survives the merge. */}
      {canWrite && (
        <div className="flex flex-col gap-2">
          {listScopeLabel && (
            <p className="text-[12.5px] leading-relaxed text-faint">
              This is {listScopeLabel}&apos;s list, so only they can be on
              the hook for it.
            </p>
          )}

          {/* Open offers from others are questions — answer them. */}
          {showGroupInfo &&
            otherOffers.map((offer) => (
              <div
                key={offer.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-hairline-strong px-3 py-2.5"
              >
                <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-muted">
                  <Avatar
                    memberId={offer.trip_member_id}
                    name={offer.member.display_name}
                    color={offer.member.avatar_color}
                    size="sm"
                  />
                  <span className="truncate">
                    {offer.member.display_name} has a spare
                  </span>
                </span>
                <EnhancedForm
                  action={acceptOfferAction}
                  intent={{
                    kind: "accept_offer",
                    itemId: item.id,
                    claimId: offer.id,
                    label: `${item.name} — take up ${offer.member.display_name}'s offer`,
                  }}
                  self={self}
                  className="flex"
                >
                  <input type="hidden" name="return_to" value={returnTo} />
                  <input type="hidden" name="claim_id" value={offer.id} />
                  <SubmitButton className="shrink-0 rounded-lg bg-pine px-3 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-pine-deep">
                    Take them up on it
                  </SubmitButton>
                </EnhancedForm>
              </div>
            ))}

          {/* A commitment clone_trip carried forward from last year,
              pencilled in rather than restored outright (migration
              0114/0115, captain decision 2026-08-02 F-04) — coverage math
              (itemProgress/itemHasGap) doesn't count it until confirmed, so
              this still reads as an open gap everywhere else. Visually
              distinct from both an ordinary commitment (no confirm step)
              and an offer (dashed ring, "I have a spare") — this is neither:
              it's "you did this last time, still doing it?" Not gated on
              showGroupInfo — same "personal fact" carve-out as the quantity/
              unclaim controls just below, since a solo trip can carry a
              provisional claim forward too. */}
          {myClaim?.provisional && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-amber-line bg-amber-soft px-3 py-2.5">
              <span className="text-[13px] text-amber-deep">
                You brought this last time — still bringing it?
              </span>
              <EnhancedForm
                action={confirmProvisionalClaimAction}
                intent={{
                  kind: "confirm_provisional",
                  itemId: item.id,
                  claimId: myClaim.id,
                  label: `${item.name} — still bringing it`,
                }}
                self={self}
                className="flex"
              >
                <input type="hidden" name="return_to" value={returnTo} />
                <input type="hidden" name="claim_id" value={myClaim.id} />
                <SubmitButton className="shrink-0 rounded-lg bg-pine px-3 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-pine-deep">
                  Still bringing it
                </SubmitButton>
              </EnhancedForm>
            </div>
          )}

          {/* Your own position: quantity (when it needs more than one) and
              the named backward step, side by side. Never advances the
              rail — an offer stays at rung ① until someone accepts it
              (report §5.1).
              Carve-out (captain decision, 2026-08-01, AGENTS.md "Progressive
              disclosure"): the quantity control and the unclaim link are
              personal facts ("how many am I bringing", "undo my own claim"),
              not coordination facts, so this outer wrapper renders whenever
              the viewer holds a claim at all — solo/personal included. The
              "Your spare is on offer" caption stays showGroupInfo-gated
              inside it: an offer can only be made through the
              showGroupInfo-only split button above, and the caption itself
              is about being visible to *other* packers, which doesn't exist
              on a solo/personal scope. */}
          {myClaim && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {showGroupInfo && myClaim.kind === "offer" && (
                <span className="text-[13px] text-muted">
                  Your spare is on offer
                </span>
              )}
              <span className="ml-auto flex items-center gap-3">
                {mineIsTheCommitment && showQtyChoice && (
                  <EnhancedForm
                    action={setClaimQuantityAction}
                    intent={{
                      kind: "claim_quantity",
                      itemId: item.id,
                      claimId: myClaim.id,
                      value: String(myClaim.quantity_claimed),
                      label: `${item.name} — bringing ${myClaim.quantity_claimed}`,
                    }}
                    self={self}
                    className="flex items-center gap-1.5"
                  >
                    <input type="hidden" name="return_to" value={returnTo} />
                    <input type="hidden" name="claim_id" value={myClaim.id} />
                    <label className="text-[12px] text-muted" htmlFor="my-qty">
                      bringing
                    </label>
                    <select
                      id="my-qty"
                      name="quantity"
                      defaultValue={myClaim.quantity_claimed}
                      onChange={(e) => e.currentTarget.form?.requestSubmit()}
                      className="rounded-md border border-hairline-strong bg-surface px-1.5 py-1 text-[13px] focus:border-pine focus:outline-none"
                    >
                      {/* A previously-numeric claim that outgrew this item's
                          now-unset range (e.g. claimed 4 of a target since
                          cleared) must still see its own value in the list. */}
                      {qtyOptions(Math.max(qtyMax, myClaim.quantity_claimed)).map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <SubmitButton className="text-[12.5px] font-medium text-pine hover:text-pine-deep">
                      Update
                    </SubmitButton>
                  </EnhancedForm>
                )}
                {/* Convert a commitment into a spare or vice versa — the gap
                    this control exists for: quick-add always self-claims a
                    commitment, and until this there was no way to say "I
                    have a spare" after the fact except withdrawing outright.
                    Group-only (an offer isn't a concept solo/personal lists
                    have — the initial split button that creates one is
                    showGroupInfo-gated too), and only before packing: the
                    sheet's Packed control is itself gated to a commitment
                    holder (D3), so a packed item's claim shouldn't be able
                    to quietly become a spare underneath it. One atomic RPC
                    (convert_claim_kind, 0110) — never unclaim-then-reclaim,
                    which would race against a second write to the same
                    claim. */}
                {showGroupInfo && !isPacked && (
                  <EnhancedForm
                    action={convertClaimKindAction}
                    intent={{
                      kind: "convert_claim",
                      itemId: item.id,
                      claimId: myClaim.id,
                      label: `${item.name} — ${
                        myClaim.kind === "assigned"
                          ? "change to a spare instead"
                          : "change to a commitment instead"
                      }`,
                    }}
                    self={self}
                    className="flex"
                  >
                    <input type="hidden" name="return_to" value={returnTo} />
                    <input type="hidden" name="claim_id" value={myClaim.id} />
                    <SubmitButton className="text-[12.5px] text-faint underline underline-offset-2 hover:text-ink">
                      {myClaim.kind === "assigned"
                        ? "Change to a spare instead"
                        : "Change to a commitment instead"}
                    </SubmitButton>
                  </EnhancedForm>
                )}
                {/* On a genuinely solo trip, "Not packed yet" already
                    covers undoing the packed state, so this "I can't
                    anymore" commitment-withdrawal link is a second,
                    near-identical undo control with nobody to coordinate
                    with (captain decision, 2026-08-02, adversarial UX audit
                    F-05). "Withdraw" for an offer claim stays visible
                    regardless — offers can only be created via the
                    showGroupInfo-gated split button, so this is a
                    vanishingly unlikely edge case, but a real "Withdraw"
                    should never be hidden. */}
                {(isGroupTrip || myClaim.kind === "offer") && (
                  <EnhancedForm
                    action={unclaimItemAction}
                    intent={{
                      kind: "unclaim",
                      itemId: item.id,
                      claimId: myClaim.id,
                      label: `${item.name} — ${myClaim.kind === "offer" ? "Withdraw" : "I can't anymore"}`,
                    }}
                    self={self}
                    className="flex"
                  >
                    <input type="hidden" name="return_to" value={returnTo} />
                    <input type="hidden" name="claim_id" value={myClaim.id} />
                    <SubmitButton className="text-[12.5px] text-faint underline underline-offset-2 hover:text-ink">
                      {myClaim.kind === "offer" ? "Withdraw" : "I can't anymore"}
                    </SubmitButton>
                  </EnhancedForm>
                )}
              </span>
            </div>
          )}

          {toBuyToggle}

          {/* Collapsed to a disclosure — eight avatars over two rows used
              to sit directly under the primary action and dominate it. */}
          {showGroupInfo && assignableMembers.length > 1 && (
            <details className="group/hand">
              <summary className="stencil flex cursor-pointer list-none items-center gap-1 text-faint [&::-webkit-details-marker]:hidden">
                Hand it to someone else
                <span
                  aria-hidden="true"
                  className="transition-transform group-open/hand:rotate-90"
                >
                  &rsaquo;
                </span>
              </summary>
              <div className="mt-2 flex flex-wrap gap-2">
                {assignableMembers.map((m) => {
                  const has = item.claims.some((c) => c.trip_member_id === m.id);
                  return (
                    <EnhancedForm
                      key={m.id}
                      action={assignItemAction}
                      intent={{
                        kind: "assign",
                        itemId: item.id,
                        memberId: m.id,
                        memberName: m.display_name,
                        memberColor: m.avatar_color,
                        label: `${item.name} — hand to ${m.display_name}`,
                      }}
                      self={self}
                    >
                      <input type="hidden" name="item_id" value={item.id} />
                      <input type="hidden" name="return_to" value={returnTo} />
                      <input type="hidden" name="member_id" value={m.id} />
                      <SubmitButton
                        disabled={has}
                        className="flex w-14 flex-col items-center gap-1 disabled:opacity-40"
                      >
                        <Avatar
                          memberId={m.id}
                          name={m.display_name}
                          size="lg"
                          color={m.avatar_color}
                        />
                        <span className="w-full truncate text-center text-[11px] text-muted">
                          {m.id === currentMemberId ? "You" : m.display_name}
                        </span>
                      </SubmitButton>
                    </EnhancedForm>
                  );
                })}
              </div>
            </details>
          )}

          {/* Removing someone else's claim is a correction, not a primary
              action. (Your own has its inline undo above.) */}
          {showGroupInfo &&
            item.claims.some((c) => c.trip_member_id !== currentMemberId) && (
              <div className="flex flex-wrap gap-2">
                {item.claims
                  .filter((c) => c.trip_member_id !== currentMemberId)
                  .map((c) => (
                    <EnhancedForm
                      key={c.id}
                      action={unclaimItemAction}
                      intent={{
                        kind: "unclaim",
                        itemId: item.id,
                        claimId: c.id,
                        label: `${item.name} — remove ${c.member.display_name}'s`,
                      }}
                      self={self}
                      className="flex"
                    >
                      <input type="hidden" name="return_to" value={returnTo} />
                      <input type="hidden" name="claim_id" value={c.id} />
                      <SubmitButton className="text-[12px] text-faint underline underline-offset-2 hover:text-ink">
                        Remove {c.member.display_name}&apos;s
                      </SubmitButton>
                    </EnhancedForm>
                  ))}
              </div>
            )}
        </div>
      )}
    </section>
  );

  // Only meaningful once there's more than one person on the trip —
  // including people who don't pack their own.
  const belongsToSection = allMembers.length > 1 && (
    <section className="flex flex-col gap-2">
      <p className="stencil text-faint">Belongs to</p>
      <p className="text-[12.5px] leading-relaxed text-faint">
        Whose thing it is — not who&apos;s covering it.
      </p>
      <div className="flex flex-wrap gap-1.5">
        <EnhancedForm
          action={setItemForAction}
          intent={{
            kind: "for_member",
            itemId: item.id,
            value: "",
            label: `${item.name} — belongs to everyone`,
          }}
          self={self}
          className="flex"
        >
          {hidden}
          <input type="hidden" name="for_member_id" value="" />
          <SubmitButton
            className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${
              item.for_member_id === null
                ? "border-pine bg-pine text-white"
                : "border-hairline-strong text-muted hover:border-pine hover:text-pine"
            }`}
          >
            Everyone
          </SubmitButton>
        </EnhancedForm>
        {allMembers.map((m) => (
          <EnhancedForm
            key={m.id}
            action={setItemForAction}
            intent={{
              kind: "for_member",
              itemId: item.id,
              value: m.id,
              label: `${item.name} — belongs to ${m.display_name}`,
            }}
            self={self}
            className="flex"
          >
            {hidden}
            <input type="hidden" name="for_member_id" value={m.id} />
            <SubmitButton
              className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${
                item.for_member_id === m.id
                  ? "border-pine bg-pine text-white"
                  : "border-hairline-strong text-muted hover:border-pine hover:text-pine"
              }`}
            >
              {m.display_name}
            </SubmitButton>
          </EnhancedForm>
        ))}
      </div>
    </section>
  );

  // Category — chips of what's already in use on this trip, so "Kitchen"
  // and "Cooking" don't fork into two sections.
  const categorySection = (
    <section className="flex flex-col gap-2">
      <p className="stencil text-faint">
        Category · used on this {vocab.noun}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {categories.map((c) => (
          <EnhancedForm
            key={c}
            action={setItemCategoryAction}
            intent={{
              kind: "category",
              itemId: item.id,
              value: c,
              label: `${item.name} — category ${c}`,
            }}
            self={self}
            className="flex"
          >
            {hidden}
            <input type="hidden" name="category" value={c} />
            <SubmitButton
              className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${
                item.category === c
                  ? "border-pine bg-pine text-white"
                  : "border-hairline-strong text-muted hover:border-pine hover:text-pine"
              }`}
            >
              {c}
            </SubmitButton>
          </EnhancedForm>
        ))}
        <form action={setItemCategoryAction} className="flex items-center gap-1.5">
          {hidden}
          <input
            name="category"
            placeholder="+ New"
            defaultValue={
              item.category && !categories.includes(item.category)
                ? item.category
                : ""
            }
            className="w-24 rounded-full border border-dashed border-hairline-strong px-3 py-1 text-[13px] placeholder:text-faint focus:border-pine focus:outline-none"
          />
          <SubmitButton className="shrink-0 text-[12.5px] font-medium text-pine hover:text-pine-deep">
            Save
          </SubmitButton>
        </form>
      </div>
    </section>
  );

  // Dietary attributes — food items only (0102). A chip per tag, same
  // instant-toggle shape as the category chips above rather than a
  // checkbox-list-plus-Save: each tap sends the whole resulting set via
  // `set_item_dietary_tags`'s full-replace RPC.
  const isFood = isFoodCategory(item.category);
  const dietarySection = isDinner || isFood ? (
    <section className="flex flex-col gap-2">
      <p className="stencil text-faint">Dietary</p>
      <div className="flex flex-wrap gap-1.5">
        {DIETARY_TAGS.map((tag) => {
          const selected = item.dietary_tags.includes(tag);
          const nextTags = selected
            ? item.dietary_tags.filter((t) => t !== tag)
            : [...item.dietary_tags, tag];
          const Icon = DIETARY_TAG_ICONS[tag];
          return (
            <EnhancedForm
              key={tag}
              action={setItemDietaryTagsAction}
              intent={{
                kind: "dietary_tags",
                itemId: item.id,
                value: nextTags.join(","),
                label: `${item.name} — ${selected ? "no longer" : ""} ${DIETARY_TAG_LABELS[tag]}`,
              }}
              self={self}
              className="flex"
            >
              {hidden}
              <input type="hidden" name="dietary_tags" value={nextTags.join(",")} />
              <SubmitButton
                aria-pressed={selected}
                className={`flex items-center gap-1 rounded-full border px-3 py-1 text-[13px] transition-colors ${
                  selected
                    ? "border-pine bg-pine text-white"
                    : "border-hairline-strong text-muted hover:border-pine hover:text-pine"
                }`}
              >
                <Icon
                  className="h-5 w-5 shrink-0"
                  style={selected ? undefined : { color: DIETARY_TAG_COLORS[tag] }}
                />
                {DIETARY_TAG_LABELS[tag]}
              </SubmitButton>
            </EnhancedForm>
          );
        })}
      </div>
    </section>
  ) : null;

  const courseSection = (
    <section className="flex flex-col gap-2">
      <p className="stencil text-faint">Course</p>
      <div className="flex flex-wrap gap-1.5">
        {DINNER_COURSES.map((course) => (
          <EnhancedForm
            key={course}
            action={setItemCourseAction}
            intent={{
              kind: "course",
              itemId: item.id,
              value: item.course === course ? "" : course,
              label: `${item.name} — ${COURSE_LABELS[course]}`,
            }}
            self={self}
            className="flex"
          >
            {hidden}
            <input type="hidden" name="course" value={course} />
            <SubmitButton
              className={`min-h-11 rounded-full border px-3 text-[13px] ${
                item.course === course
                  ? "border-pine bg-pine text-white"
                  : "border-hairline-strong text-muted"
              }`}
            >
              {COURSE_LABELS[course]}
            </SubmitButton>
          </EnhancedForm>
        ))}
      </div>
    </section>
  );

  const arrivalSection = (
    <section className="flex flex-col gap-2">
      <p className="stencil text-faint">When it arrives</p>
      <div className="flex flex-wrap gap-1.5">
        {ARRIVAL_STATES.map((state) => (
          <EnhancedForm
            key={state}
            action={setItemArrivalAction}
            intent={{
              kind: "arrival",
              itemId: item.id,
              value: item.arrival_state === state ? "" : state,
              label: `${item.name} — ${ARRIVAL_LABELS[state]}`,
            }}
            self={self}
            className="flex"
          >
            {hidden}
            <input type="hidden" name="arrival_state" value={state} />
            <SubmitButton
              className={`min-h-11 rounded-full border px-3 text-[13px] ${
                item.arrival_state === state
                  ? "border-pine bg-pine text-white"
                  : "border-hairline-strong text-muted"
              }`}
            >
              {ARRIVAL_LABELS[state]}
            </SubmitButton>
          </EnhancedForm>
        ))}
      </div>
    </section>
  );

  const containsSection = (
    <form action={setItemContainsAction} className="flex flex-col gap-2">
      {hidden}
      <label className="text-[13px] text-ink">
        Contains
        <input
          name="contains_text"
          defaultValue={item.contains_text ?? ""}
          placeholder="nuts, dairy"
          className="mt-1 w-full rounded-lg border border-hairline-strong px-3 py-2 text-[14px]"
        />
      </label>
      <SubmitButton className="self-start min-h-11 text-[13px] font-medium text-pine">
        Save
      </SubmitButton>
    </form>
  );

  return (
    <>
      {/* Backdrop doubles as the close affordance. */}
      <SheetCloseLink
        href={closeHref}
        aria-label="Close"
        className="fixed inset-0 z-40 bg-ink/25 backdrop-blur-[1px]"
      />

      <div
        /* Kit List: the radius is already gone via --radius-2xl; the
           border goes to the strong rule so the panel's edge reads as a
           drawn line rather than a card seam. The shadow STAYS — the Kit
           List bans shadows on things sitting in the page's own flow, and
           an overlay isn't one. Depth here is the only signal that this
           panel is on top of the list, not part of it. */
        className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t-2 border-hairline-strong bg-surface shadow-[0_-8px_40px_rgba(32,40,45,0.18)] sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[400px] sm:rounded-none sm:rounded-l-2xl sm:border-l-2 sm:border-t-0 sm:shadow-[-8px_0_40px_rgba(32,40,45,0.12)]"
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        id="item-sheet"
        tabIndex={-1}
      >
        {/* Grab handle, phones only. */}
        <div className="flex justify-center pt-2 sm:hidden">
          <span className="h-1 w-9 rounded-full bg-hairline-strong" />
        </div>

        <div className="flex flex-col gap-6 px-5 pb-8 pt-4">
          <div
            className={`flex gap-3 ${
              editingName ? "flex-col" : "items-start justify-between"
            }`}
          >
            <div className={editingName ? "w-full min-w-0" : "min-w-0 flex-1"}>
              {/* 26px, not the 22px of the surrounding sheet: an item's
                  name is the working sheet's Hanken subject and heading. */}
              <ItemTitleEditor
                tripId={tripId}
                listId={listId}
                itemId={item.id}
                name={item.name}
                category={item.category}
                notes={item.notes}
                canWrite={canEditContent}
                editing={editingName}
                editHref={editItemHref}
                cancelHref={returnTo}
                quantityControl={
                  canEditContent ? (
                    needed !== null ? (
                      <QuantityStepper
                        itemId={item.id}
                        itemName={item.name}
                        needed={needed}
                        committed={committed}
                        self={self}
                        hidden={hidden}
                      />
                    ) : (
                      <UnsetQuantityControl
                        itemId={item.id}
                        committed={committed}
                        self={self}
                        hidden={hidden}
                      />
                    )
                  ) : (
                    needed !== null &&
                    needed > 1 && (
                      <span className="stencil ml-2 align-middle text-faint">
                        need {needed}
                      </span>
                    )
                  )
                }
              />
              {mealName && (
                <p className="mt-0.5 text-[13px] text-muted">
                  From {mealName}
                </p>
              )}
              {changeAttribution && (
                <p className="mt-0.5 text-[12px] text-faint">{changeAttribution}</p>
              )}
            </div>
            {(canEditContent || canDeleteContent) && (
              <span
                className={`flex shrink-0 items-center gap-2.5 ${
                  editingName ? "self-end" : "pt-1.5"
                }`}
              >
                {/* Skip takes the item off the ladder entirely (report §5.2)
                  — a quiet link beside Delete, not a rung on the rail:
                  there's no non-destructive meaning for "back to Needed"
                  (D2), and going out of play isn't part of that journey
                  anyway. */}
              {canEditContent && (
              <EnhancedForm
                action={setItemStatusAction}
                intent={{
                  kind: "status",
                  itemId: item.id,
                  value: isSkipped ? "unclaimed" : "not_needed",
                  label: `${item.name} — ${isSkipped ? "add it back" : `not this ${vocab.noun}`}`,
                }}
                self={self}
                className="flex"
              >
                {hidden}
                <input
                  type="hidden"
                  name="status"
                  value={isSkipped ? "unclaimed" : "not_needed"}
                />
                <SubmitButton className="text-[12px] text-faint underline underline-offset-2 hover:text-ink">
                  {isSkipped ? "Add it back" : `Not this ${vocab.noun}`}
                </SubmitButton>
              </EnhancedForm>
              )}
              {canDeleteContent && (itemOtherClaimants.length > 0 ? (
                // Someone else is bringing (or has offered a spare of) this —
                // route through the same ?confirm= + ConfirmDialog pattern
                // bulk-delete already uses, naming them, rather than deleting
                // instantly out from under their commitment.
                <Link
                  href={deleteConfirmHref}
                  aria-label="Delete item"
                  title="Delete item"
                  className="-my-1 rounded px-1 py-1 text-faint transition-colors hover:text-danger"
                >
                  <TrashIcon className="h-4 w-4" />
                </Link>
              ) : (
                <form action={deleteItemAction} className="flex">
                  <input type="hidden" name="trip_id" value={tripId} />
                  <input type="hidden" name="list_id" value={listId} />
                  <input type="hidden" name="item_id" value={item.id} />
                  {/* Deleting closes the sheet — land back on wherever it was
                      opened from (the trip page's inline view or the full list
                      page), not always the full list page (closeHref, not
                      returnTo, since there's no item left to reopen a sheet for). */}
                  <input type="hidden" name="return_to" value={closeHref} />
                  <SubmitButton
                    aria-label="Delete item"
                    title="Delete item"
                    className="rounded px-1 text-faint transition-colors hover:text-danger"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </SubmitButton>
                </form>
              ))}
            </span>
            )}
          </div>

          {progressionSection}

          {/* Category sits in the open, right after the rail — a joined
              member re-sorting a mis-categorised item is "restructuring the
              list," not fiddling with metadata, and the audit that prompted
              this (`data/wpt-ux-audit-main-chain`) found it buried inside
              "Edit details" with no hint of what was in there. Everything
              else in that disclosure (charging, pack-last, gear, borrowed
              gear, a photo) stays folded — those are real per-item
              attributes most items never set, where category is a fact
              every item already has and any member might want to fix. */}
          {canEditContent && (isDinner ? courseSection : categorySection)}
          {isDinner && canEditContent && arrivalSection}
          {isDinner && canEditContent && containsSection}

          {/* Ownership/remaining metadata — folded into one secondary
              section so the sheet leads with the progression rail above,
              not with metadata. Auto-opens once any of the charge/
              pack-last/gear/borrowed attributes is already set, same rule
              the old "More" disclosure used, so an item mid-use never
              hides its own state. */}
          {(isDinner ? canEditContent : canWrite) && (
          <details
            className="group"
            open={
              item.charge_state !== null ||
              item.pack_last ||
              item.is_gear ||
              item.borrowed_from !== null ||
              item.dietary_tags.length > 0 ||
              item.item_photo_url !== null
            }
          >
            <summary className="stencil flex cursor-pointer list-none items-center gap-1 text-faint [&::-webkit-details-marker]:hidden">
              Edit details
              <span
                aria-hidden="true"
                className="transition-transform group-open:rotate-90"
              >
                &rsaquo;
              </span>
            </summary>

            <div className="mt-3 flex flex-col gap-5">
              {belongsToSection}
              {dietarySection}

              {/* A plain one-off photo of this exact item — identifying
                  which brand of sunscreen, what the borrowed cooler looks
                  like. Independent of the gear-photo feature below: any
                  list writer may set it, not just the item's claimant, and
                  it has nothing to do with "This is gear". See 0111. */}
              <div className="flex items-start gap-3">
                <ItemPhotoUpload
                  itemId={item.id}
                  currentPhotoPath={item.item_photo_path}
                  photoUrl={item.item_photo_url}
                />
                <div className="flex flex-1 flex-col gap-2 pt-1">
                  <p className="text-[12.5px] text-faint">
                    Add a photo so everyone knows exactly which one you mean.
                  </p>
                  <form action={setItemPhotoAction} className="flex items-center gap-1.5">
                    {hidden}
                    <input
                      name="photo_url"
                      placeholder="or paste an image URL"
                      className="w-full min-w-0 rounded-lg border border-hairline-strong px-2.5 py-1.5 text-[12.5px] placeholder:text-faint focus:border-pine focus:outline-none"
                    />
                    <SubmitButton className="shrink-0 text-[12.5px] font-medium text-pine hover:text-pine-deep">
                      Save
                    </SubmitButton>
                  </form>
                  {item.item_photo_url && (
                    <form action={setItemPhotoAction} className="flex">
                      {hidden}
                      <input type="hidden" name="photo_url" value="" />
                      <SubmitButton className="text-[12px] text-faint underline underline-offset-2 hover:text-danger">
                        Remove photo
                      </SubmitButton>
                    </form>
                  )}
                </div>
              </div>
            </div>

            {/* Charging — one boolean pair, no separate feature. The master
                toggle only ever means "track charging for this item at all"
                (null vs not); the label and the button below it are what
                carry the live needs_charge/charged state, so a charged item
                never reads as though it's still flat. */}
            <EnhancedForm
              action={setChargeStateAction}
              intent={{
                kind: "charge",
                itemId: item.id,
                value: item.charge_state === null ? "needs_charge" : "",
                label: `${item.name} — ${item.charge_state === null ? "track charging" : "stop tracking charging"}`,
              }}
              self={self}
              className="mt-2"
            >
              <input type="hidden" name="item_id" value={item.id} />
              <input type="hidden" name="return_to" value={returnTo} />
              <input
                type="hidden"
                name="charge_state"
                value={item.charge_state === null ? "needs_charge" : ""}
              />
              <SubmitButton
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-hairline px-3 py-2.5 text-left transition-colors hover:border-hairline-strong"
              >
                <span className="text-[14px] text-ink">
                  {item.charge_state === "charged"
                    ? "Charged"
                    : "Needs charging before you go"}
                </span>
                <span
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                    item.charge_state !== null ? "bg-ok" : "bg-hairline-strong"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                      item.charge_state !== null ? "left-[18px]" : "left-0.5"
                    }`}
                  />
                </span>
              </SubmitButton>
            </EnhancedForm>

            {item.charge_state === "needs_charge" && (
              <EnhancedForm
                action={setChargeStateAction}
                intent={{
                  kind: "charge",
                  itemId: item.id,
                  value: "charged",
                  label: `${item.name} — charged`,
                }}
                self={self}
                className="mt-2 flex"
              >
                <input type="hidden" name="item_id" value={item.id} />
                <input type="hidden" name="return_to" value={returnTo} />
                <input type="hidden" name="charge_state" value="charged" />
                <SubmitButton
                  className="w-full rounded-lg bg-amber-soft px-3 py-2 text-[13px] font-medium text-amber-deep transition-colors hover:bg-amber-line/40"
                >
                  ⚡ Mark it charged
                </SubmitButton>
              </EnhancedForm>
            )}

            {item.charge_state === "charged" && (
              <EnhancedForm
                action={setChargeStateAction}
                intent={{
                  kind: "charge",
                  itemId: item.id,
                  value: "needs_charge",
                  label: `${item.name} — needs charging`,
                }}
                self={self}
                className="mt-2 flex"
              >
                <input type="hidden" name="item_id" value={item.id} />
                <input type="hidden" name="return_to" value={returnTo} />
                <input type="hidden" name="charge_state" value="needs_charge" />
                <SubmitButton
                  className="w-full rounded-lg bg-ok-soft px-3 py-2 text-[13px] font-medium text-ok-deep transition-colors hover:bg-ok-soft/70"
                >
                  Gone flat again?
                </SubmitButton>
              </EnhancedForm>
            )}

            {/* The freezer/toothbrush/shoes-you're-wearing flag. Orthogonal to
                status — this can be true of something you still need to buy. */}
            <EnhancedForm
              action={setPackLastAction}
              intent={{
                kind: "pack_last",
                itemId: item.id,
                value: item.pack_last ? "false" : "true",
                label: `${item.name} — ${item.pack_last ? "can pack now" : "can't pack until you go"}`,
              }}
              self={self}
              className="mt-2"
            >
              <input type="hidden" name="item_id" value={item.id} />
              <input type="hidden" name="return_to" value={returnTo} />
              <input
                type="hidden"
                name="pack_last"
                value={item.pack_last ? "false" : "true"}
              />
              <SubmitButton
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-hairline px-3 py-2.5 text-left transition-colors hover:border-hairline-strong"
              >
                <span className="text-[14px] text-ink">
                  Can&apos;t {vocab.packVerb} it until you go
                </span>
                <span
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                    item.pack_last ? "bg-amber" : "bg-hairline-strong"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                      item.pack_last ? "left-[18px]" : "left-0.5"
                    }`}
                  />
                </span>
              </SubmitButton>
            </EnhancedForm>

            {/* Durable equipment, not a consumable — explicit, never
                inferred. Feeds gear memory (what this person usually
                brings) once it's been packed, and the wrap-up "gear that
                crossed households" screen. */}
            <EnhancedForm
              action={setItemGearAction}
              intent={{
                kind: "is_gear",
                itemId: item.id,
                value: item.is_gear ? "false" : "true",
                label: `${item.name} — ${item.is_gear ? "not gear" : "this is gear"}`,
              }}
              self={self}
              className="mt-2"
            >
              <input type="hidden" name="item_id" value={item.id} />
              <input type="hidden" name="return_to" value={returnTo} />
              <input
                type="hidden"
                name="is_gear"
                value={item.is_gear ? "false" : "true"}
              />
              <SubmitButton className="flex w-full items-center justify-between gap-3 rounded-lg border border-hairline px-3 py-2.5 text-left transition-colors hover:border-hairline-strong">
                <span className="text-[14px] text-ink">This is gear</span>
                <span
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                    item.is_gear ? "bg-pine" : "bg-hairline-strong"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                      item.is_gear ? "left-[18px]" : "left-0.5"
                    }`}
                  />
                </span>
              </SubmitButton>
            </EnhancedForm>
            <p className="mt-1.5 px-1 text-[12.5px] leading-relaxed text-faint">
              Durable stuff, not something you use up. The first time you
              pack it, we&apos;ll remember you usually bring it — and
              suggest it again next trip.
            </p>

            {/* Borrowed from someone outside the trip entirely — a
                neighbour's tent, a friend's cool bag. Independent of claims:
                there's no trip member to attach a claim to. Surfaces its own
                return reminder in Wrap up once the trip ends. */}
            <form
              action={setItemBorrowedFromAction}
              className="mt-2 flex items-center gap-2"
            >
              {hidden}
              <label className="shrink-0 text-[13px] text-muted" htmlFor="borrowed_from">
                Borrowed from
              </label>
              <input
                id="borrowed_from"
                name="borrowed_from"
                placeholder="e.g. a neighbour"
                defaultValue={item.borrowed_from ?? ""}
                className="w-full min-w-0 rounded-lg border border-hairline-strong px-2.5 py-1.5 text-[13px] placeholder:text-faint focus:border-pine focus:outline-none"
              />
              <SubmitButton className="shrink-0 text-[13px] font-medium text-pine hover:text-pine-deep">
                Save
              </SubmitButton>
            </form>

            {item.is_gear && (item.gear_photo_url || myClaim?.kind === "assigned") && (
              <div className="mt-2 flex items-start gap-3">
                {myClaim?.kind === "assigned" && myPersonKey ? (
                  <>
                    <GearPhotoUpload
                      itemId={item.id}
                      personKey={myPersonKey}
                      currentPhotoPath={item.gear_photo_path}
                      photoUrl={item.gear_photo_url}
                    />
                    <div className="flex flex-1 flex-col gap-2 pt-1">
                      <p className="text-[12.5px] text-faint">
                        Add a photo so the group knows it&apos;s yours.
                      </p>
                      <form action={setItemGearPhotoAction} className="flex items-center gap-1.5">
                        {hidden}
                        <input
                          name="photo_url"
                          placeholder="or paste an image URL"
                          className="w-full min-w-0 rounded-lg border border-hairline-strong px-2.5 py-1.5 text-[12.5px] placeholder:text-faint focus:border-pine focus:outline-none"
                        />
                        <SubmitButton className="shrink-0 text-[12.5px] font-medium text-pine hover:text-pine-deep">
                          Save
                        </SubmitButton>
                      </form>
                      {item.gear_photo_url && (
                        <form action={setItemGearPhotoAction} className="flex">
                          {hidden}
                          <input type="hidden" name="photo_url" value="" />
                          <SubmitButton className="text-[12px] text-faint underline underline-offset-2 hover:text-danger">
                            Remove photo
                          </SubmitButton>
                        </form>
                      )}
                    </div>
                  </>
                ) : (
                  item.gear_photo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.gear_photo_url}
                      alt=""
                      className="h-20 w-20 shrink-0 rounded-lg border border-hairline object-cover"
                    />
                  )
                )}
              </div>
            )}
          </details>
          )}

          {/* The conversation about this thing. Solo trips pass null — there
              is nobody to ask, and the coordination vocabulary shouldn't
              appear at all. */}
          {thread && (
            <div className="border-t border-hairline pt-5">
              <MessageThread
                thread={thread}
                tripId={tripId}
                currentMemberId={currentMemberId}
                returnTo={returnTo}
                anchor={{ itemId: item.id }}
                householdName={householdName}
                placeholder={`Ask everyone about ${item.name}…`}
                emptyLine="Not sure which one, or how many? Ask here — the whole trip sees it, and it stays with this item instead of getting buried in the general chat, ready whenever you check back."
              />
            </div>
          )}

          <div className="sticky bottom-0 z-10 -mb-8 flex items-center justify-end gap-3 border-t border-hairline bg-surface pb-4 pt-4">
            <SheetCloseLink
              href={closeHref}
              className="rounded-lg bg-pine px-6 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep"
            >
              Done
            </SheetCloseLink>
          </div>
        </div>
      </div>
    </>
  );
}
