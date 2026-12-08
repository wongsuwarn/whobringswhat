"use client";

import { SheetLink } from "@/components/SheetLink";
import { StoreItem } from "@/components/StoreItem";
import { EnhancedForm } from "@/components/EnhancedForm";
import type { SelfMember } from "@/components/TripStoreProvider";
import type { ItemWithClaims } from "@/types/models";
import type { Vocab } from "@/lib/vocab";
import {
  DIETARY_TAG_COLORS,
  type DietaryTag,
  itemHasGap,
  itemProgress,
  shortDisplayName,
  unsetQuantityTally,
} from "@/lib/items";
import type { Thread } from "@/lib/messages";
import { Avatar, AvatarCluster } from "@/components/Avatar";
import { TalkChip } from "@/components/MessageThread";
import { SubmitButton } from "@/components/SubmitButton";
import {
  DairyFreeIcon,
  GlutenFreeIcon,
  HalalIcon,
  KosherIcon,
  NutFreeIcon,
  VeganIcon,
  VegetarianIcon,
} from "@/components/icons";
import {
  claimItemAction,
  setItemStatusAction,
} from "@/app/trips/[tripId]/lists/[listId]/actions";
import { ARRIVAL_LABELS, isArrivalState } from "@/lib/dinner";

const DIETARY_TAG_ICONS: Record<
  DietaryTag,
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
 * Dietary badges deliberately skip the `!dimmed && item.status !== "packed"`
 * gate `BasketIcon`/pack_last use — those hide once an item is settled
 * because they're workflow state ("still needs doing"). A dietary tag is a
 * safety-relevant fact about the item itself (an allergy matters just as
 * much once something's packed, or skipped), so it stays visible regardless
 * of status.
 */
function DietaryBadges({ tags }: { tags: string[] }) {
  const known = tags.filter((t): t is DietaryTag => t in DIETARY_TAG_ICONS);
  if (known.length === 0) return null;
  return (
    <span className="flex shrink-0 items-center gap-1">
      {known.map((tag) => {
        const Icon = DIETARY_TAG_ICONS[tag];
        return (
          <Icon
            key={tag}
            className="h-5 w-5 shrink-0"
            style={{ color: DIETARY_TAG_COLORS[tag] }}
          />
        );
      })}
    </span>
  );
}

/**
 * Two layers per row:
 *   line 1 — the item itself: status circle, name, and any per-item flags
 *   line 2 — the group conversation about it: who's covering it, what's short
 *
 * Group complexity only ever adds the second line. On a solo trip line 2
 * never renders, so the same component is a plain checklist.
 *
 * The row body is a link into the item sheet (?item=<id>) rather than an
 * inline cluster of buttons — one tap target for everything else, so the
 * actions live in one place instead of being repeated on every line. The
 * status circle is the one exception: on a writable, in-play item it's a
 * real tick control (a sibling of the link, not nested inside it — a
 * <button> can't nest inside an <a>), because it already looked like one.
 */

/**
 * The status enum's states in one visual grammar, so the left edge of the
 * list can be read down in a single pass:
 *   tick     — packed
 *   empty    — still to pack
 *   dashed   — not needed this trip (deliberately out of play)
 *   ok ring  — committed (claimed)
 *
 * "Still to buy" is no longer one of these — `to_buy` is an orthogonal flag
 * (0098/D1), rendered as its own badge alongside the pack_last/charge_state
 * ones rather than baked into this mark, since an item can now be committed
 * *and* still need buying at once.
 *
 * `showGroupInfo` collapses the `claimed` ring to the plain unclaimed ring on
 * a solo trip — there's no "someone else" for that ring to mean anything
 * about, and solo items still accumulate claims via pack-implies-claim.
 *
 * Shared between the plain (non-interactive) mark and the real tick button —
 * one visual grammar, whether or not this row happens to be tappable.
 */
function PackedCheckIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-3 w-3" aria-hidden="true">
      <path
        d="M5 10.5l3.2 3.2L15 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function statusMarkStyle(
  status: ItemWithClaims["status"],
  coveredByOthers = false,
  gap = false,
  showGroupInfo = true,
) {
  if (status === "packed") {
    if (gap) {
      // A partial commitment ("need 4, 2 covered") packed by its claimant
      // still leaves the rest an open gap — the claimant's own share is
      // done, but the mark can't read as fully settled (captain decision
      // 2026-08-02, F-12). Same amber tokens as the uncommitted gap dot,
      // wrapped around the still-true packed check rather than replacing it.
      return {
        className: "border-2 border-amber-deep bg-amber-soft text-amber-deep",
        icon: <PackedCheckIcon />,
      };
    }
    return { className: "bg-ok text-white", icon: <PackedCheckIcon /> };
  }
  if (status === "not_needed") {
    return {
      className: "border border-dashed border-hairline-strong",
      icon: null,
    };
  }
  if (status === "claimed" && showGroupInfo) {
    if (coveredByOthers) {
      // Solid, not a ring — a hollow ring reads as an empty checkbox
      // waiting to be filled in, which is backwards for a state that's
      // already settled and isn't asking the viewer to do anything.
      return { className: "bg-muted", icon: null };
    }
    // Same ok-soft/ok tokens as the "X's bringing it" chip below it
    // (line2Content) and the QuantityMeter's committed segments — the
    // app's one existing visual language for "someone's on it", just
    // never carried up to this mark before. Genuinely covered, but not
    // yet done, so it stays short of the packed tick's solid fill.
    return { className: "border-2 border-ok bg-ok-soft", icon: null };
  }
  if (gap) {
    // Same amber tokens as the "Needs someone"/"N more needed" chips this
    // dot replaces on an uncommitted item.
    return { className: "border-2 border-amber-deep bg-amber-soft", icon: null };
  }
  return { className: "border-2 border-hairline-strong", icon: null };
}

/** The word behind each status circle — the only place it's spelled out for
 * screen readers on a read-only row, since the chip that used to carry it
 * (`· packed`/`· brought`) read as a tense of "bringing it" rather than a
 * separate fact. `coveredByOthers` mirrors the visible settled-state word:
 * once packed status is masked to everyone but the claimant (`items_visible`,
 * PRs #29/#30), a non-claimant genuinely cannot tell "claimed" from
 * "packed" apart any more, so the sr-only text shouldn't claim to either.
 * Captain decision (2026-08-02): the settled state itself — your own packed
 * item, or someone else's committed one — reads as "Sorted" either way, since
 * a scanning user has no reason to know the masking distinction exists; only
 * the still-pending "Claimed"/"Not yet packed" wording stays separate.
 * `showGroupInfo` mirrors `statusMarkStyle`'s solo collapse (§2.6). */
function statusLabel(
  status: ItemWithClaims["status"],
  vocab: Vocab,
  coveredByOthers = false,
  gap = false,
  showGroupInfo = true,
) {
  const suffix = gap ? " — needs someone" : "";
  if (status === "packed") return gap ? `Sorted${suffix}` : "Sorted";
  if (status === "not_needed") return `Not this ${vocab.noun}`;
  if (status === "claimed" && showGroupInfo) {
    return coveredByOthers ? "Sorted" : "Claimed";
  }
  return `Not yet ${vocab.packedAdj}${suffix}`;
}

/** The gap dot/tick's `title` tooltip — split from `statusLabel` because the
 * wording differs by *why* it's a gap: nobody's claimed it at all, vs. a
 * packed partial commitment where someone has, just not enough of it. */
function gapMarkTitle(status: ItemWithClaims["status"], gap: boolean): string | undefined {
  if (!gap) return undefined;
  return status === "packed"
    ? "Packed, but the rest of what's needed isn't anyone's yet"
    : "Nobody's said they'll bring this yet";
}

function StatusMark({
  status,
  vocab,
  coveredByOthers = false,
  gap = false,
  showGroupInfo = true,
}: {
  status: ItemWithClaims["status"];
  vocab: Vocab;
  coveredByOthers?: boolean;
  gap?: boolean;
  showGroupInfo?: boolean;
}) {
  const { className, icon } = statusMarkStyle(
    status,
    coveredByOthers,
    gap,
    showGroupInfo,
  );
  return (
    <span
      title={gapMarkTitle(status, gap)}
      className={`mt-0.5 inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full ${className}`}
    >
      {icon}
      <span className="sr-only">
        {statusLabel(status, vocab, coveredByOthers, gap, showGroupInfo)}
      </span>
    </span>
  );
}

/** Still needs buying — an independent badge (0098/D1), same family as
 * `Bolt` for charging: to_buy is orthogonal to status, so it can no longer
 * live inside the status mark itself (an item can be committed *and* still
 * need buying). */
function BasketIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <title>Still to buy</title>
      <path
        d="M3 6h14l-1.6 8.2a1.5 1.5 0 01-1.5 1.2H6.1a1.5 1.5 0 01-1.5-1.2z M7 6a3 3 0 016 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The same circle, but a real control: tap to pack, tap again to unpack.
 * Marking anything other than "packed" packed also records the tapper as
 * claimant server-side (set_item_status) — packing implies claiming.
 * "Not needed" items don't get this control — there's nothing to tick on
 * something deliberately out of play.
 */
function TickButton({
  item,
  returnTo,
  vocab,
  self,
  gap = false,
  showGroupInfo = true,
}: {
  item: ItemWithClaims;
  returnTo: string;
  vocab: Vocab;
  /** This viewer's own trip-member identity — needed to paint the
   * "packing implies claiming" claim chip optimistically. */
  self: SelfMember | null;
  gap?: boolean;
  showGroupInfo?: boolean;
}) {
  const packed = item.status === "packed";
  const nextStatus = packed ? "claimed" : "packed";
  const { className, icon } = statusMarkStyle(item.status, false, gap, showGroupInfo);
  return (
    <EnhancedForm
      action={setItemStatusAction}
      intent={{
        kind: "status",
        itemId: item.id,
        value: nextStatus,
        label: `${item.name} — ${packed ? `not ${vocab.packedAdj}` : vocab.packedAdj}`,
      }}
      self={self}
      className="mt-0.5 shrink-0"
    >
      <input type="hidden" name="item_id" value={item.id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <input type="hidden" name="status" value={nextStatus} />
      {/* Tap-target padding (WCAG 2.2, 44x44 — this is the single most-used
          gesture on the screen): the button's own hit area grows to 44x44,
          but the -m-3 exactly cancels the +p-3 in the flex flow, so the row
          doesn't grow or shift — only an inner 20x20 span carries the drawn
          circle, unchanged in size. */}
      <SubmitButton
        title={gapMarkTitle(item.status, gap)}
        aria-label={`Mark ${item.name} ${packed ? `not ${vocab.packedAdj}` : vocab.packedAdj}`}
        className="-m-3 inline-flex h-11 w-11 items-center justify-center rounded-full p-3 transition-transform active:scale-90"
      >
        <span
          className={`flex h-[20px] w-[20px] items-center justify-center rounded-full ${className}`}
        >
          {icon}
        </span>
      </SubmitButton>
    </EnhancedForm>
  );
}

/**
 * Desktop-only, hover-revealed "I'll bring it" — a new UI entry point onto
 * the existing `claimItemAction`/`claim` `TickIntent`, not new backend work
 * (`trip-store.ts` already paints this optimistically). Deliberately
 * `hidden sm:flex` — mobile/touch rows are unchanged, tap still just opens
 * the sheet. `opacity-0 group-hover:opacity-100 focus-within:opacity-100`
 * (paired with `group` on the row's outer `<div>`) makes it reachable by
 * keyboard focus as well as mouse hover, not mouse-only.
 *
 * Always mounted at its natural width, even on a row where nobody can
 * quick-claim yet (`eligible={false}`) — that keeps every writable row's
 * trailing gutter the same fixed width, so the badges just to its left
 * (pack_last/to_buy/charge) always anchor to the same boundary rather than
 * sitting flush against the row's true edge on some rows and stopping well
 * short of it — with an unexplained-looking gap — on others, depending on
 * whether this control happens to apply. An ineligible slot stays fully
 * inert (`pointer-events-none`, never opacity-revealed, unfocusable,
 * `aria-hidden`) — it's a spacer, not a disabled control.
 */
function QuickClaimButton({
  item,
  returnTo,
  self,
  eligible,
}: {
  item: ItemWithClaims;
  returnTo: string;
  self: SelfMember | null;
  eligible: boolean;
}) {
  const { committed, needed } = itemProgress(item);
  // Unset quantity has no target to fall short of — default to bringing 1,
  // same as the sheet's own "I'll bring it" default for an unset item.
  const quantity =
    needed === null ? 1 : Math.min(Math.max(needed - committed, 1), needed);
  return (
    <EnhancedForm
      action={claimItemAction}
      intent={{
        kind: "claim",
        itemId: item.id,
        claimKind: "assigned",
        quantity,
        label: `${item.name} — I'll bring it`,
      }}
      self={self}
      aria-hidden={eligible ? undefined : true}
      className={`hidden shrink-0 self-start transition-opacity sm:flex ${
        eligible
          ? "opacity-0 focus-within:opacity-100 group-hover:opacity-100"
          : "pointer-events-none opacity-0"
      }`}
    >
      <input type="hidden" name="item_id" value={item.id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <input type="hidden" name="kind" value="assigned" />
      <input type="hidden" name="quantity" value={quantity} />
      <SubmitButton
        tabIndex={eligible ? undefined : -1}
        className="rounded-full border border-hairline-strong px-2.5 py-1 text-[12px] font-medium text-muted transition-colors hover:border-pine hover:text-pine focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine"
      >
        I&apos;ll bring it
      </SubmitButton>
    </EnhancedForm>
  );
}

function TakeOnButton({
  item,
  returnTo,
  self,
}: {
  item: ItemWithClaims;
  returnTo: string;
  self: SelfMember | null;
}) {
  const { committed, needed } = itemProgress(item);
  const quantity =
    needed === null ? 1 : Math.min(Math.max(needed - committed, 1), needed);
  return (
    <EnhancedForm
      action={claimItemAction}
      intent={{
        kind: "claim",
        itemId: item.id,
        claimKind: "assigned",
        quantity,
        label: `${item.name} — take it on`,
      }}
      self={self}
      className="shrink-0 self-center"
    >
      <input type="hidden" name="item_id" value={item.id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <input type="hidden" name="kind" value="assigned" />
      <input type="hidden" name="quantity" value={quantity} />
      <SubmitButton className="inline-flex min-h-11 items-center rounded-full bg-pine px-3 text-[13px] font-semibold text-white transition-colors hover:bg-pine-deep">
        Take it on
      </SubmitButton>
    </EnhancedForm>
  );
}

function Bolt({ charged }: { charged: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`h-4 w-4 shrink-0 ${charged ? "text-ok" : "text-amber"}`}
      aria-hidden="true"
    >
      <title>{charged ? "Charged" : "Needs charging"}</title>
      <path
        d="M11 2L4 11h4.5L9 18l7-9h-4.5z"
        fill="currentColor"
        opacity={charged ? 0.55 : 1}
      />
    </svg>
  );
}

/**
 * One committer's pending-claim chip — a commitment not yet settled
 * (dashed amber if it's a provisional carry-forward, solid ok-soft
 * otherwise). Extracted so the same chip can render either promoted to
 * line 1 (the sole other committer, the dominant avatar signal) or listed
 * in full on line 2 (when there's more than one and the line-1 slot only
 * has room for a summary cluster). `h-6` matches every other line-2 chip's
 * height regardless of whether it carries an avatar — a text-only chip
 * (e.g. the gap chip) sitting next to one of these must not read shorter
 * (captain annotation, 2026-08-02).
 *
 * `pinRight`: when promoted to line 1, this chip and the plain
 * settled-avatar span below it are the only two shapes sharing that fixed
 * slot, and — found live, a follow-up to the fixed-slot fix itself — a
 * right-aligned block whose LEADING element is the avatar still lands that
 * avatar at a different x per row, because the block's own width (and so
 * where its leading edge starts) varies with the committer's name length.
 * `pinRight` reverses the internal order so the avatar is the block's
 * TRAILING (rightmost) element instead, with the name/pill text extending
 * to its left — the avatar's own position is then anchored to the slot's
 * fixed right edge regardless of text length, matching the plain
 * settled-avatar span's own `pinRight` handling. The line-2 listing
 * (`showPendingCommitterDetailOnLine2`) doesn't share a single fixed
 * anchor with anything else, so it keeps the original avatar-leads layout.
 */
function PendingCommitterChip({
  claim,
  pinRight = false,
}: {
  claim: ItemWithClaims["claims"][number];
  pinRight?: boolean;
}) {
  const order = pinRight ? "flex-row-reverse pl-2 pr-0.5" : "pl-0.5 pr-2";
  if (claim.provisional) {
    return (
      <span
        className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-amber-line bg-amber-soft py-0.5 text-[12px] font-medium text-amber-deep ${order}`}
      >
        <Avatar
          memberId={claim.trip_member_id}
          name={claim.member.display_name}
          size="sm"
          color={claim.member.avatar_color}
        />
        {shortDisplayName(claim.member.display_name)} brought this last time
      </span>
    );
  }
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-ok-soft py-0.5 text-[12px] font-medium text-ok-deep ${order}`}
    >
      <Avatar
        memberId={claim.trip_member_id}
        name={claim.member.display_name}
        size="sm"
        color={claim.member.avatar_color}
      />
      {`${shortDisplayName(claim.member.display_name)}'s`} bringing it
      {claim.quantity_claimed > 1 ? ` · ${claim.quantity_claimed}` : ""}
    </span>
  );
}

/** Segmented meter — only earns its place when more than one is needed. */
function QuantityMeter({
  committed,
  needed,
}: {
  committed: number;
  needed: number;
}) {
  return (
    <span
      className="inline-flex items-center gap-[3px]"
      title={`${committed} of ${needed} covered`}
    >
      {Array.from({ length: Math.min(needed, 8) }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`h-1.5 w-3.5 rounded-full ${
            i < committed
              ? "bg-ok"
              : "bg-amber-soft outline outline-1 outline-amber-line"
          }`}
        />
      ))}
    </span>
  );
}

interface ItemRowProps {
  item: ItemWithClaims;
  /** This viewer's trip_members.id, if they're a member of the trip. */
  currentMemberId: string | null;
  /** Same viewer, with the bits the tick control needs to paint the
   * "packing implies claiming" chip optimistically before the RPC echoes
   * back a claim row (which has no joined member fields). */
  currentMember?: SelfMember | null;
  /** Group vocabulary only appears when there's a group to coordinate with. */
  showGroupInfo: boolean;
  /** Which grouped view this row renders inside. A category section mixes
   * claimants, so its rows carry their own ownership chip; a person section
   * already says whose items these are via its header, so rows there skip
   * the chip and show only the status word. Defaults to "category" — every
   * other caller (the flat, ungrouped default) mixes claimants the same way
   * a labelled category section does. */
  groupMode?: "category" | "person";
  /** False when this list belongs to a subgroup the viewer isn't part of. */
  canWrite: boolean;
  /** Current page URL — the sheet opens as a query param on top of it. */
  returnTo: string;
  /** Select mode: the row grows a checkbox for the bulk-edit form. */
  selectable?: boolean;
  /** Whose bag it goes in, when someone's said. */
  forMemberName?: string | null;
  /** Which meal put this on the list, when it hopped here from one. */
  mealName?: string | null;
  /** This outing's nouns and verbs — "trip"/"pack" vs "event"/"bring". */
  vocab: Vocab;
  /** Talk about this item. Null on a solo trip — nobody to talk to. */
  thread?: Thread | null;
  /** Dinner proposals get a visible "Take it on" instead of the hover claim. */
  dinnerTakeOn?: boolean;
}

/**
 * Resolves `item` against the trip store's live copy before rendering
 * (`StoreItem` — report §3.2/§4's trick, applied to the whole row rather
 * than just the tick mark) so a Tier-1 tick's optimistic paint — the status
 * mark *and* the "packing implies claiming" chip on line 2 — shows up in
 * the same frame as the tap, not a render later. Safe to do unconditionally
 * across every row: every trip route is under `TripStoreProvider`
 * (`trips/[tripId]/layout.tsx`), and a `.find()` per item is cheap even at
 * the "one person, 110 items" scale AGENTS.md describes.
 */
export function ItemRow(props: ItemRowProps) {
  return (
    <StoreItem item={props.item}>
      {(liveItem) => <ItemRowInner {...props} item={liveItem} />}
    </StoreItem>
  );
}

function ItemRowInner({
  item,
  currentMemberId,
  currentMember = null,
  showGroupInfo,
  groupMode = "category",
  canWrite,
  returnTo,
  selectable = false,
  forMemberName = null,
  mealName = null,
  vocab,
  thread = null,
  dinnerTakeOn = false,
}: ItemRowProps) {
  const { committed, needed } = itemProgress(item);
  // "I need 3 pillows" is a fact whether or not anyone else is coming, so the
  // count shows on any trip. The coverage meter — how many of the 3 someone
  // has committed to — is the part that only means anything in a group.
  const showQuantity = needed !== null && needed > 1;
  const showMeter = showGroupInfo && needed !== null && needed > 1;
  // Unset quantity has no meter to draw (no target to divide into segments)
  // — a running total instead, group-only, and only once there's something
  // to report. Plain "N total" regardless of how units split between
  // committers — the AvatarCluster next to it already shows who's involved
  // (captain decision 2026-08-02, wpt-unset-tally-simplify-total).
  const unsetTally = needed === null ? unsetQuantityTally(item) : null;
  const showUnsetTally = showGroupInfo && unsetTally !== null;
  // The trivial one-person-bringing-one-unit case has nothing for the
  // numeric tally to add over the tick mark, avatar and settled status word
  // — same reasoning as `showQuantity`'s `needed > 1` gate above. The
  // AvatarCluster/branch selection above still keys off `showUnsetTally`
  // unchanged; only the number itself hides here (captain feedback,
  // 2026-08-02, wpt-unset-tally-hide-trivial).
  const showUnsetTallyLabel =
    showUnsetTally &&
    !(unsetTally!.totalUnits === 1 && unsetTally!.committerCount === 1);
  const unsetTallyLabel = unsetTally ? `${unsetTally.totalUnits} total` : null;
  const gap = itemHasGap(item);
  const short = needed !== null ? needed - committed : 0;
  // The exact condition the old plain "Needs someone" pill used — now
  // carried by the status dot itself instead of a repeated text pill.
  const gapDot = showGroupInfo && gap && committed === 0;

  const sheetHref = `${returnTo}${returnTo.includes("?") ? "&" : "?"}item=${item.id}`;

  const dimmed = item.status === "not_needed";
  const packed = item.status === "packed";
  // `gapDot` only ever fires pre-pack (nobody's claimed a thing yet) since
  // packing implies claiming — a packed item always has committed >= 1, so
  // it can never hit `committed === 0`. A packed-but-partial item still
  // needs its own mark to say so, via the general `gap` flag instead.
  const markGap = packed ? gap : gapDot;

  const commitments = item.claims.filter((c) => c.kind === "assigned");
  const offers = item.claims.filter((c) => c.kind === "offer");

  // Claimed, but not by the viewer — settled as far as they're concerned,
  // so it reads with the same muted weight as a packed item rather than
  // full-ink like something still needing a decision. Gated on
  // showGroupInfo (there's nobody else to claim anything on a solo trip)
  // and specifically on someone *else's* commitment — the viewer's own
  // "You're bringing it" claim should still read as an open, tappable tick.
  //
  // Derived from claims, not `item.status === "claimed"` — the redesign's
  // load-bearing rule (report §3): reading commitment off the enum inherits
  // whatever drift already exists between `status` and `item_claims` in live
  // data (§2.3), which would silently let a non-claimant tick-pack someone
  // else's committed item whenever that drift landed it on `unclaimed`.
  const committedByOther =
    showGroupInfo &&
    item.status !== "packed" &&
    commitments.some((c) => c.trip_member_id !== currentMemberId);

  // Whether the viewer is themselves a claimant (commitment or offer) on
  // this item — the same test `is_item_claimant()` runs server-side to
  // decide whether they see the item's true `packed` status or the masked
  // `claimed` stand-in (`items_visible`, PRs #29/#30). A settled item (no
  // open gap, not still needing to be bought) only gets the new row-level
  // ownership treatment — everything else keeps the older multi-claimant
  // chip list below, since collapsing a split commitment into one word/chip
  // isn't part of the approved design.
  const viewerIsClaimant = item.claims.some(
    (c) => c.trip_member_id === currentMemberId,
  );
  const settledCommitment =
    showGroupInfo &&
    !gap &&
    !dimmed &&
    !item.to_buy &&
    commitments.length > 0;
  // Someone other than the viewer has this covered. Gate on the viewer not
  // being a claimant at all (not just not-a-committer) — an offer still
  // means they can see the real status themselves.
  const coveredByOthers = settledCommitment && !viewerIsClaimant;
  // Every *other* committer (never the viewer — their own status is already
  // carried by the row's tick/dot mark, same reasoning
  // `wpt-drop-status-word-redundant` used to drop the settled-state word),
  // deduped by member. Shared by every line-2 branch — pending, settled
  // numeric and settled unset-quantity alike — so "who else is on this"
  // reads the same regardless of quantity shape or pack status (captain
  // decision, `wpt-commitment-avatar-consistency`: the viewer's own avatar
  // must never appear here, and exactly one other committer always gets an
  // avatar + first name).
  const otherCommitters = [
    ...new Map(
      commitments
        .filter((c) => c.trip_member_id !== currentMemberId)
        .map((c) => [c.trip_member_id, c]),
    ).values(),
  ];
  // A category section mixes claimants, so its rows carry their own chip;
  // a person section already says whose items these are via its header.
  const showClaimantChip = groupMode !== "person";

  // The one dominant avatar signal, promoted to sit on line 1 next to the
  // tick/status mark — bookending the row instead of the mark and the
  // avatar stair-stepping diagonally across two lines (captain decision,
  // 2026-08-02, from a Lavish mockup review). Exactly one avatar-shaped
  // thing lives here: a settled single committer (plain avatar + name), a
  // settled cluster, or — pending — the sole other committer's own claim
  // chip. More than one *pending* committer has no single chip that
  // unambiguously represents all of them, so line 1 gets a summary
  // AvatarCluster while the full per-committer chips stay listed on line 2
  // (the brief's own suggested collapse for that case).
  const otherCommittersDominant = settledCommitment
    ? showClaimantChip
      ? otherCommitters.length === 1
        ? "single"
        : otherCommitters.length > 1
          ? "cluster"
          : "none"
      : "none"
    : otherCommitters.length === 1
      ? "single"
      : otherCommitters.length > 1
        ? "cluster"
        : "none";
  // Only the pending, more-than-one case still needs its full per-committer
  // chip list on line 2 — a settled cluster is fully summarized by the
  // AvatarCluster on line 1 (matching how it already worked before this
  // change), and a pending single committer's one chip is entirely promoted
  // with nothing left to duplicate below.
  const showPendingCommitterDetailOnLine2 =
    !settledCommitment && otherCommitters.length > 1;

  // The row-level "I'll bring it" quick-claim (captain addition, desktop
  // hover-revealed only — see QuickClaimButton below): offered whenever
  // nobody has committed yet, same "nothing on it" test the rail's own
  // primary claim button uses, not gated on gap/dimmed separately since
  // those are already excluded by the branch this renders in.
  const showQuickClaim = showGroupInfo && commitments.length === 0;

  // The dominant avatar signal itself — a settled single committer's plain
  // avatar + name, a settled cluster, or (pending) the sole other
  // committer's own claim chip. Rendered on line 1, at the outer right
  // edge, bookending the row against the tick/status mark on the left.
  //
  // Both single-committer shapes are `flex-row-reverse` here (`pinRight` on
  // the chip; inline on the plain span) — found live, a follow-up to the
  // fixed-slot fix itself: right-aligning the whole span/chip as one block
  // still let the avatar (its leading element) land at a different x per
  // row, since the block's width varies with the committer's name length.
  // Reversing puts the avatar at the block's TRAILING edge instead, so it
  // anchors to the slot's fixed right edge regardless of text length; the
  // name/pill text extends further left for a longer name instead of
  // shifting the avatar. The cluster shape needs no such treatment — it has
  // no leading/trailing text pushing it around, so it already sits flush
  // against the same right edge.
  const dominantAvatarNode =
    otherCommittersDominant === "single" && settledCommitment ? (
      <span className="inline-flex shrink-0 flex-row-reverse items-center gap-1 text-[12px] font-medium text-muted">
        <Avatar
          memberId={otherCommitters[0].trip_member_id}
          name={otherCommitters[0].member.display_name}
          size="sm"
          color={otherCommitters[0].member.avatar_color}
        />
        {shortDisplayName(otherCommitters[0].member.display_name)}
      </span>
    ) : otherCommittersDominant === "single" ? (
      <PendingCommitterChip claim={otherCommitters[0]} pinRight />
    ) : otherCommittersDominant === "cluster" ? (
      <AvatarCluster
        members={otherCommitters.map((c) => c.member)}
        size="sm"
      />
    ) : null;

  // Everything on line 1 except the status mark — shared between the plain
  // (mark inline) and tickable (mark pulled out as a sibling control) rows.
  // Wrapped in its own flex-wrap container (name+notes on one side, badges
  // or the dominant avatar on the other) so a long item name colliding with
  // trailing content at narrow widths wraps the right-hand group onto its
  // own line instead of overlapping or forcing horizontal scroll.
  const topRowRest = (line1Badges: React.ReactNode) => (
    <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3 gap-y-1">
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span
            className={`text-[15px] font-medium ${
              dimmed
                ? "text-faint line-through"
                : packed || committedByOther
                  ? "text-faint"
                  : "text-ink"
            }`}
          >
            {item.name}
          </span>
          {showQuantity && (
            <span className="stencil shrink-0 text-faint">need {needed}</span>
          )}
        </div>
        {forMemberName && (
          <span className="mt-0.5 inline-block rounded-full bg-canvas-deep px-1.5 py-0.5 text-[11px] font-medium text-muted">
            for {forMemberName}
          </span>
        )}
        {mealName && (
          <span className="mt-0.5 inline-block rounded-full bg-canvas-deep px-1.5 py-0.5 text-[11px] font-medium text-muted">
            from {mealName}
          </span>
        )}
        {item.notes && (
          <p className="mt-0.5 text-[13px] text-muted">{item.notes}</p>
        )}
        {dimmed && !item.notes && (
          <p className="mt-0.5 text-[13px] text-faint">Not this {vocab.noun}</p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
        {line1Badges}
        {dominantAvatarNode}
      </div>
    </div>
  );

  // Per-item badges — pack_last, to_buy, charge_state, dietary tags — used
  // to sit in a shrink-to-fit cluster on line 1 next to the dominant avatar,
  // which is exactly what pushed the avatar to a different horizontal
  // position on almost every row (captain live regression report on #200:
  // the Chingford picnic event). They therefore stay on line 2 whenever the
  // fixed line-1 avatar slot or meaningful line-2 content is present. A
  // badge-only row with no dominant avatar can safely use that otherwise
  // empty trailing slot instead, keeping the badge attached to its item
  // without disturbing the avatar column. These are per-item facts, not
  // group-coordination ones, so they keep showing on solo trips too.
  const hasPackLastBadge = item.pack_last && !dimmed && item.status !== "packed";
  const hasToBuyBadge = item.to_buy && !dimmed && item.status !== "packed";
  const hasDietaryBadges = item.dietary_tags.some(
    (t) => t in DIETARY_TAG_ICONS,
  );
  const arrivalLabel = isArrivalState(item.arrival_state)
    ? ARRIVAL_LABELS[item.arrival_state]
    : null;
  const containsLabel = item.contains_text?.trim()
    ? `Contains ${item.contains_text.trim()}`
    : null;
  const hasItemBadges =
    hasPackLastBadge ||
    hasToBuyBadge ||
    Boolean(item.charge_state) ||
    hasDietaryBadges ||
    Boolean(arrivalLabel) ||
    Boolean(containsLabel);
  const itemBadges = (
    <>
      {hasPackLastBadge && (
        <span
          title={`Can't ${vocab.packVerb} it until you go`}
          className="stencil inline-flex h-6 shrink-0 items-center rounded-full bg-amber-soft px-1.5 text-amber-deep"
        >
          pack last
        </span>
      )}
      {hasToBuyBadge && <BasketIcon className="h-4 w-4 shrink-0 text-amber" />}
      {item.charge_state && <Bolt charged={item.charge_state === "charged"} />}
      <DietaryBadges tags={item.dietary_tags} />
      {arrivalLabel && (
        <span className="stencil inline-flex h-6 shrink-0 items-center text-faint">
          {arrivalLabel}
        </span>
      )}
      {containsLabel && (
        <span className="stencil inline-flex h-6 shrink-0 items-center text-ink">
          {containsLabel}
        </span>
      )}
    </>
  );

  // Line 2 — the group conversation. Absent entirely on solo trips.
  //
  // Whether an item is settled (fully covered, possibly still unpacked) or
  // still pending (an open gap), the viewer's own commitment never earns an
  // avatar here — the row's own tick/dot mark already says whether *they*
  // have it sorted (captain decision, `wpt-commitment-avatar-consistency`,
  // 2026-08-02, matching `wpt-drop-status-word-redundant`'s reasoning for
  // the settled-state word). Exactly one other committer always gets an
  // avatar + first name, regardless of numeric vs. unset quantity or
  // settled vs. pending; more than one other committer falls back to the
  // avatars-only `AvatarCluster`, same shape unset-quantity items already
  // used for a crowd.
  const line2Content = (
    <>
      {/* The coverage meter/unset-quantity tally used to sit at the right
          end of line 1 — it drops here now that the dominant avatar signal
          has taken that spot (captain decision, 2026-08-02). */}
      {showMeter && needed !== null && !dimmed && (
        <QuantityMeter committed={committed} needed={needed} />
      )}
      {showUnsetTallyLabel && !dimmed && (
        <span className="stencil h-6 shrink-0 leading-6 text-faint">
          {unsetTallyLabel}
        </span>
      )}

      {/* The sole other committer (settled or pending) is already promoted
          to line 1 above — nothing left to repeat here. More than one
          *pending* committer still lists every chip in full, since the
          line-1 slot only has room for a summary AvatarCluster in that case. */}
      {showPendingCommitterDetailOnLine2 &&
        otherCommitters.map((c) => (
          <PendingCommitterChip key={c.id} claim={c} />
        ))}

      {offers.map((c) => {
        const isYou = c.trip_member_id === currentMemberId;
        return (
          <span
            key={c.id}
            className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-hairline-strong py-0.5 pl-0.5 pr-2 text-[12px] text-muted"
          >
            <Avatar
              memberId={c.trip_member_id}
              name={c.member.display_name}
              size="sm"
              color={c.member.avatar_color}
            />
            {isYou
              ? "You have a spare on offer"
              : `${shortDisplayName(c.member.display_name)} has a spare${gap && canWrite ? " — take them up?" : ""}`}
          </span>
        );
      })}

      {gap && committed > 0 && (
        <span
          title={`${short} more needed — nobody's said they'll bring the rest yet`}
          className="inline-flex h-6 shrink-0 items-center rounded-full bg-amber-soft px-2 text-[12px] font-semibold text-amber-deep"
        >
          {short} more needed
        </span>
      )}

      {/* Talk about this item belongs on the conversation line, next to
          who's covering it — it's the same conversation. */}
      {thread && <TalkChip thread={thread} />}
    </>
  );

  // Now that the settled-state word is gone (captain decision, 2026-08-02 —
  // the tick/dot shape already says it), and the viewer's own avatar is
  // never shown here either (see line2Content above), a commitment with no
  // *other* committer to show (the common case: your own single-claimant
  // item, settled or still pending) can leave line2Content rendering
  // nothing at all. Skip the wrapping margin/div entirely in that case, or
  // the row grows an empty blank line underneath it.
  const hasLine2Content =
    (showMeter && needed !== null && !dimmed) ||
    (showUnsetTallyLabel && !dimmed) ||
    showPendingCommitterDetailOnLine2 ||
    offers.length > 0 ||
    (gap && committed > 0) ||
    Boolean(thread && thread.messages.length > 0);

  // A badge-only cluster belongs to the item name's line when the fixed
  // trailing slot is otherwise empty. If an avatar occupies that slot, or
  // if there is meaningful visible line-2 content for the badges to join,
  // keep the badges below — this is the condition that preserves #201's
  // stable avatar column while avoiding an icon-only second line.
  const showItemBadgesOnLine1 =
    hasItemBadges &&
    dominantAvatarNode === null &&
    !(showGroupInfo && !dimmed && hasLine2Content);
  const showItemBadgesOnLine2 = hasItemBadges && !showItemBadgesOnLine1;

  // Status mark inline (line 2 indented to sit under the name, past the
  // mark's own width) — used wherever the mark isn't pulled out as a
  // separate tick control.
  const body = (
    <>
      <div className="flex items-start gap-3">
        <StatusMark
          status={item.status}
          vocab={vocab}
          coveredByOthers={coveredByOthers}
          gap={markGap}
          showGroupInfo={showGroupInfo}
        />
        {topRowRest(showItemBadgesOnLine1 ? itemBadges : null)}
      </div>
      {(showItemBadgesOnLine2 ||
        (showGroupInfo && !dimmed && hasLine2Content)) && (
        <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5 pl-8">
          {showItemBadgesOnLine2 && itemBadges}
          {showGroupInfo && !dimmed && line2Content}
        </div>
      )}
    </>
  );

  // Same content, but without the mark — it's rendered as a sibling tick
  // control instead, so line 2 needs no indent to line up under the name.
  const restBody = (
    <>
      <div className="flex items-start gap-3">
        {topRowRest(showItemBadgesOnLine1 ? itemBadges : null)}
      </div>
      {(showItemBadgesOnLine2 || (showGroupInfo && hasLine2Content)) && (
        <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
          {showItemBadgesOnLine2 && itemBadges}
          {showGroupInfo && line2Content}
        </div>
      )}
    </>
  );

  // In select mode the row is a label wrapping its checkbox, so tapping
  // anywhere on it ticks — the row stops being a link into the sheet.
  if (selectable) {
    return (
      <li id={`item-row-${item.id}`} className="border-b border-hairline last:border-0">
        <label className="flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors hover:bg-pine-soft/40 has-[:checked]:bg-pine-soft/60">
          <input
            type="checkbox"
            name="item_ids"
            value={item.id}
            className="mt-1 h-[18px] w-[18px] shrink-0 accent-pine"
          />
          <span className="min-w-0 flex-1">{body}</span>
        </label>
      </li>
    );
  }

  // A row on someone else's list used to be inert — nothing to open, nothing
  // to try. It opens now, because there is finally something to do with
  // another household's item: read where it's got to, and ask about it. The
  // sheet it opens has no controls, only the answer and a way to ask.
  if (!canWrite && !thread) {
    return (
      <li
        id={`item-row-${item.id}`}
        className="border-b border-hairline px-4 py-3 last:border-0"
      >
        {body}
      </li>
    );
  }

  // A writable, in-play item gets a real tick control beside the row —
  // the circle used to look like a radio button but only the row-as-link
  // actually did anything. Tapping the circle now ticks in place; tapping
  // the rest of the row still opens the sheet. Dimmed ("not needed") items
  // keep the plain mark — there's nothing to tick on something opted out.
  // An item someone *else* has committed to also keeps the plain mark: the
  // tick control's own tap-to-pack doesn't touch their claim (set_item_status
  // only inserts a claim when none exists), but letting any other member
  // complete someone else's commitment with one tap read as an ordinary open
  // checkbox — the explicit controls for that ("Remove Nadia's", "I'll bring
  // it too") live one tap away in the sheet instead.
  if (canWrite && !dimmed && !committedByOther) {
    return (
      <li id={`item-row-${item.id}`} className="border-b border-hairline last:border-0">
        <div className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-pine-soft/40">
          <TickButton
            item={item}
            returnTo={returnTo}
            vocab={vocab}
            self={currentMember}
            gap={markGap}
            showGroupInfo={showGroupInfo}
          />
          {/* prefetch={false}: opening this sheet marks its thread read, and
              a hover is not an opening. SheetLink intercepts the click when
              hydrated and inside a list page's SheetProvider (pushState,
              zero fetch); otherwise it's this same plain link. */}
          <SheetLink href={sheetHref} itemId={item.id} className="min-w-0 flex-1">
            {restBody}
          </SheetLink>
          {/* Desktop-only, hover-revealed quick-claim (captain addition) —
              a third sibling of the tick control and the link, never nested
              inside either: `EnhancedForm` renders a `<form>`, which can no
              more nest inside `SheetLink`'s `<a>` than the tick `<button>`
              could (see the tap-target note above). `opacity-0
              group-hover:opacity-100 focus-within:opacity-100` on the
              parent's `group` class reveals it on hover *or* keyboard
              focus — a mouse click already implies hover, so this never
              introduces a click target the pointer can't see. Always
              mounted, `eligible={showQuickClaim}` — see its own doc comment
              for why an ineligible row still reserves this width. */}
          {dinnerTakeOn && commitments.length === 0 ? (
            <TakeOnButton item={item} returnTo={returnTo} self={currentMember} />
          ) : dinnerTakeOn ? null : (
            <QuickClaimButton
              item={item}
              returnTo={returnTo}
              self={currentMember}
              eligible={showQuickClaim}
            />
          )}
        </div>
      </li>
    );
  }

  return (
    <li className="border-b border-hairline last:border-0">
      {/* prefetch={false}: opening this sheet marks its thread read, and a
          hover is not an opening. */}
      <SheetLink
        href={sheetHref}
        itemId={item.id}
        className="block px-4 py-3 transition-colors hover:bg-pine-soft/40"
      >
        {body}
      </SheetLink>
    </li>
  );
}
