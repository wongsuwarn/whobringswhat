import type {
  Item,
  ItemClaim,
  ItemWithClaims,
  ListWithItems,
  TripMessage,
  MessageWithAuthor,
} from "@/types/models";
import type { Thread } from "@/lib/messages";
import { itemProgress } from "@/lib/items";
import type { DinnerSnapshot } from "@/lib/dinner";

/**
 * The trip's shared coordination state, per
 * `wpt-live-sync-design/decisions/store-boundary.md`: `items` and
 * `item_claims` (nested in `lists[].items[].claims`), `lists`, and
 * `trip_messages`/`trip_thread_reads` (already folded into `threads` by
 * `buildThreads`). Not the whole trip bundle — meals, members, subgroups,
 * asks stay on their own tabs' server-rendered path (boundary (c) would make
 * the trip-tab routes vestigial, per AGENTS.md's "trip tabs are routes, not
 * state").
 */
export interface TripClientState {
  tripId: string;
  lists: ListWithItems[];
  threads: Map<string, Thread>;
  /** This viewer's own trip_members.id, or null if they aren't a member
   * (shouldn't normally happen — the layout only mounts this for a trip the
   * viewer can see) — needed to subscribe to `member:<id>`, the topic a
   * personal list's mutations broadcast to (report §2.5, migration 0077). */
  selfMemberId: string | null;
  /** Null on every camping trip. Live-updated from the dinner_state broadcast. */
  dinner?: DinnerSnapshot | null;
}

/**
 * Projects `getTripBundle`'s result down to what the client store owns.
 * Exists because `getTripBundle` returns the `supabase` client itself
 * (can't cross to a client component) and the full `user` object (not
 * needed client-side, carries an email) — this is the hard boundary the
 * design report's §3.2 calls for, not optional plumbing.
 *
 * `threads` stays a `Map`: React 19's RSC serializer carries it across the
 * server/client boundary as-is, so no JSON re-encoding is needed here.
 */
export function toClientState(
  tripId: string,
  bundle: {
    lists: ListWithItems[];
    threads: Map<string, Thread>;
    currentMember: { id: string } | null;
    dinner?: DinnerSnapshot | null;
  },
): TripClientState {
  return {
    tripId,
    lists: bundle.lists,
    threads: bundle.threads,
    selfMemberId: bundle.currentMember?.id ?? null,
    dinner: bundle.dinner ?? null,
  };
}

// --- Phase 2: optimistic writes, Tier-1 only --------------------------------
//
// `TickIntent` mirrors `offline-queue.ts`'s `PendingOp` deliberately for the
// two kinds ("status"/"charge") that are also wired to the offline queue:
// it's the same durable-outbox shape, reused rather than re-invented (report
// §1.4). Every other kind below extends the same instant-paint mechanism to
// the rest of the item sheet's controls (a follow-up task) but is
// deliberately NOT wired into the offline queue — see AGENTS.md/`PendingOp`.

export type TickIntent =
  | { kind: "status"; itemId: string; value: string; label: string }
  | { kind: "charge"; itemId: string; value: string; label: string }
  | { kind: "for_member"; itemId: string; value: string; label: string }
  | { kind: "category"; itemId: string; value: string; label: string }
  | { kind: "quantity"; itemId: string; value: string; label: string }
  /**
   * The stepper's own "+1"/"-1" — a signed delta applied server-side inside
   * `adjust_item_quantity_needed` (migration 0109), never an absolute value
   * computed from this client's possibly-stale local copy of `needed`. Two
   * concurrent presses of the same button must compose (+1 and +1 = +2),
   * which a client-computed absolute value can't guarantee: the second
   * press's `needed + 1` would overwrite the first press's result rather
   * than add to it. The plain "quantity" kind above stays for every other
   * caller that legitimately means "set it to exactly this" (the free-text
   * "Set a number" control, category-chip read-modify-write).
   */
  | { kind: "quantity_delta"; itemId: string; delta: number; label: string }
  /** "Not sure how many" — clears `quantity_needed` to null. A distinct kind
   * rather than a sentinel `quantity` value: "quantity"'s optimistic apply
   * parses `value` as a positive integer and no-ops otherwise, so a sentinel
   * would silently do nothing rather than clear. */
  | { kind: "quantity_unset"; itemId: string; label: string }
  | { kind: "pack_last"; itemId: string; value: string; label: string }
  | { kind: "to_buy"; itemId: string; value: string; label: string }
  | { kind: "is_gear"; itemId: string; value: string; label: string }
  /** Which dietary attributes this item satisfies/avoids (0102) — a full
   * replace of the whole set, not a person's own dietary needs. `value` is
   * the resulting set as a comma-joined string (tag names never contain a
   * comma), same "encode the whole thing as a string" shape `for_member`
   * uses for a uuid. */
  | { kind: "dietary_tags"; itemId: string; value: string; label: string }
  | {
      kind: "claim_quantity";
      itemId: string;
      claimId: string;
      value: string;
      label: string;
    }
  | { kind: "unclaim"; itemId: string; claimId: string; label: string }
  | {
      kind: "claim";
      itemId: string;
      claimKind: "assigned" | "offer";
      quantity: number;
      label: string;
    }
  | { kind: "accept_offer"; itemId: string; claimId: string; label: string }
  | {
      kind: "assign";
      itemId: string;
      memberId: string;
      memberName: string;
      memberColor: string | null;
      label: string;
    }
  /**
   * Converts your own existing claim between "assigned" (commitment) and
   * "offer" (spare) — `convert_claim_kind` (migration 0110), one atomic RPC
   * rather than unclaim-then-reclaim, since `claim_item` is unique on
   * (item_id, trip_member_id, kind) and calling it again with the other kind
   * would create a second row instead of converting the first.
   */
  | { kind: "convert_claim"; itemId: string; claimId: string; label: string }
  /**
   * Turns a `clone_trip`-carried provisional claim ("you brought this last
   * time, still bringing it?") back into an ordinary commitment —
   * `confirm_provisional_claim` (migration 0114/0115). Withdrawing one needs
   * no new intent; it's still a real claim row, so the existing "unclaim"
   * kind already handles it.
   */
  | { kind: "confirm_provisional"; itemId: string; claimId: string; label: string }
  | { kind: "course"; itemId: string; value: string; label: string }
  | { kind: "arrival"; itemId: string; value: string; label: string };

/** The caller's own trip-member identity — needed to paint an optimistic
 * "packing implies claiming"/claim chip before the RPC echoes back a claim
 * row, since the raw `item_claims` row the RPC returns has no joined
 * `member`. */
export interface SelfMember {
  id: string;
  display_name: string;
  avatar_color: string | null;
}

/** `set_item_status`, `claim_item`, `assign` (also `claim_item` under the
 * hood) — the RPC's own jsonb `{item, claim}` shape (migration 0075/0078). */
export interface ItemClaimRpcResult {
  item: Item;
  claim: ItemClaim | null;
}

/** `set_charge_state`, `update_item` (category), `set_pack_last`,
 * `set_item_for` — jsonb `{item}`, no claims side effect. */
export interface ItemOnlyRpcResult {
  item: Item;
}

/** `accept_offer` — `{item, claim}` plus the offer it may have folded away. */
export interface AcceptOfferRpcResult {
  item: Item;
  claim: ItemClaim | null;
  deleted_offer_id: string | null;
}

/** `unclaim_item` — `item` is null when the delete matched no row (not the
 * caller's own claim), mirroring the RPC's own silent no-op. */
export interface UnclaimRpcResult {
  claim_id: string;
  item_id: string;
  item: Item | null;
}

/** `convert_claim_kind` — `{item, claim}` plus the source claim it may have
 * folded away when a claim of the target kind already existed. */
export interface ConvertClaimRpcResult {
  item: Item;
  claim: ItemClaim | null;
  deleted_claim_id: string | null;
}

/**
 * `set_item_gear` (0045) and `set_claim_quantity` (0008) predate the Tier-1
 * jsonb rollout (migration 0075) and still return their bare row — an `items`
 * row and an `item_claims` row respectively, not a `{item: ...}` wrapper.
 */
export type TickRpcResult =
  | ItemClaimRpcResult
  | ItemOnlyRpcResult
  | AcceptOfferRpcResult
  | UnclaimRpcResult
  | ConvertClaimRpcResult
  | Item
  | ItemClaim;

/** @deprecated kept as an alias — `ItemClaimRpcResult` is the general name now. */
export type StatusRpcResult = ItemClaimRpcResult;
/** @deprecated kept as an alias — `ItemOnlyRpcResult` is the general name now. */
export type ChargeRpcResult = ItemOnlyRpcResult;

const OPTIMISTIC_PREFIX = "optimistic-";

function upsertItem(
  lists: ListWithItems[],
  itemId: string,
  updater: (item: ItemWithClaims) => ItemWithClaims,
): ListWithItems[] {
  let changed = false;
  const next = lists.map((list) => {
    const idx = list.items.findIndex((it) => it.id === itemId);
    if (idx === -1) return list;
    changed = true;
    const items = list.items.slice();
    items[idx] = updater(items[idx]);
    return { ...list, items };
  });
  return changed ? next : lists;
}

/**
 * Inserts an RPC's own authoritative item into the list it belongs to, for
 * when `upsertItem` found nothing to update — an item that's genuinely
 * absent from this client's `lists`, not just one whose claims changed.
 *
 * This closes a real gap in the self-claim quick-add path: `addItemAction`
 * calls `revalidatePath(..., "layout")` before its redirect specifically so
 * a just-added item reaches `TripStoreProvider`'s `lists` (see that
 * function's own comment and AGENTS.md's "revalidateTripFromPath" section),
 * but that race isn't always won — confirmed live (`wpt-cant-mark-packed-urgent`)
 * via a debug trace showing `upsertItem` correctly reporting `changed: false`
 * for a newly self-claimed item's own first tick, while the RPC itself
 * still returned 200 and the database still updated. Every *read* path
 * already treats "item missing from the store" as expected and recoverable
 * (`ItemSheetSlot`'s `serverItems` fallback, `StoreItem`'s per-item merge —
 * see AGENTS.md); this is the same acceptance on the write side. Before this
 * fix, `reconcileTick` silently dropped the update in that case, so the
 * click's own RPC would succeed while the screen looked untouched — no
 * error, nothing to explain why nothing happened.
 *
 * `gear_photo_url`/`gear_photo_path` aren't part of a Tier-1 RPC's row
 * (resolved separately via `get_trip_gear_photos` on a full page load) and
 * default to null on insert — a minor, self-healing gap (the photo shows up
 * on the next real navigation) next to the change that actually matters
 * (status/claims taking effect at all).
 */
function insertIfMissing(
  lists: ListWithItems[],
  itemId: string,
  item: Item,
  claims: ItemWithClaims["claims"],
): ListWithItems[] {
  if (lists.some((list) => list.items.some((it) => it.id === itemId))) return lists;
  let inserted = false;
  const next = lists.map((list) => {
    if (list.id !== item.list_id) return list;
    inserted = true;
    return {
      ...list,
      items: [...list.items, { ...item, claims, gear_photo_url: null, gear_photo_path: null }],
    };
  });
  return inserted ? next : lists;
}

/** Builds the one-element claims array to insert alongside a brand-new item
 * — mirrors `mergeClaimIntoClaims`'s "resolve a known member, else fall back
 * to `self`" rule, but there's no existing claims list to search for a
 * previously-seen member since the item itself didn't exist locally. */
function soleClaimForInsert(
  claim: ItemClaim | null | undefined,
  self: SelfMember | null,
): ItemWithClaims["claims"] {
  if (!claim) return [];
  const member =
    self && self.id === claim.trip_member_id
      ? { id: self.id, display_name: self.display_name, avatar_color: self.avatar_color }
      : { id: claim.trip_member_id, display_name: "", avatar_color: null };
  return [{ ...claim, member }];
}

function makeOptimisticClaim(
  itemId: string,
  suffix: string,
  member: SelfMember | { id: string; display_name: string; avatar_color: string | null },
  quantity: number,
  kind: ItemClaim["kind"],
): ItemWithClaims["claims"][number] {
  return {
    id: `${OPTIMISTIC_PREFIX}${itemId}-${suffix}`,
    item_id: itemId,
    trip_member_id: member.id,
    quantity_claimed: quantity,
    kind,
    returned_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    // A claim made just now through the app is never provisional — that
    // flag only ever arrives already-set, carried forward by clone_trip
    // (migration 0114/0115).
    provisional: false,
    member: {
      id: member.id,
      display_name: member.display_name,
      avatar_color: member.avatar_color,
    },
  };
}

/**
 * The optimistic paint: a guess, not a belief (report §3.3). Mirrors each
 * RPC's own side effects closely enough to avoid pop-in (e.g.
 * `set_item_status`'s "packing implies claiming", `claim_item`/`accept_offer`
 * flipping an `unclaimed` item to `claimed`, `unclaim_item` resetting to
 * `unclaimed` once the last claim is gone) — but the guess is always
 * overwritten by `reconcileTick`'s authoritative RPC result, so it doesn't
 * have to be exact (e.g. a same-tick race with another claim is still
 * resolved correctly).
 */
export function applyOptimisticTick(
  lists: ListWithItems[],
  intent: TickIntent,
  self: SelfMember | null,
): ListWithItems[] {
  return upsertItem(lists, intent.itemId, (item) => {
    switch (intent.kind) {
      case "charge":
        return {
          ...item,
          charge_state: (intent.value || null) as ItemWithClaims["charge_state"],
        };

      case "status": {
        const nextStatus = intent.value as ItemWithClaims["status"];
        let claims = item.claims;
        if (nextStatus === "packed" && item.claims.length === 0 && self) {
          claims = [makeOptimisticClaim(item.id, "status", self, 1, "assigned"), ...claims];
        }
        return { ...item, status: nextStatus, claims };
      }

      case "for_member":
        return { ...item, for_member_id: intent.value || null };

      case "category":
        return {
          ...item,
          category: item.category === intent.value ? null : intent.value,
        };

      case "quantity": {
        const qty = Number.parseInt(intent.value, 10);
        if (!Number.isFinite(qty) || qty < 1) return item;
        return { ...item, quantity_needed: qty };
      }

      case "quantity_delta": {
        // A guess only — the real floor/composition is enforced server-side
        // by adjust_item_quantity_needed and this paint is overwritten by
        // reconcileTick's authoritative result either way.
        const floor = Math.max(1, itemProgress(item).committed);
        const next = (item.quantity_needed ?? floor) + intent.delta;
        return { ...item, quantity_needed: Math.max(floor, next) };
      }

      case "quantity_unset":
        return { ...item, quantity_needed: null };

      case "pack_last":
        return { ...item, pack_last: intent.value === "true" };

      case "to_buy":
        return { ...item, to_buy: intent.value === "true" };

      case "is_gear":
        return { ...item, is_gear: intent.value === "true" };

      case "dietary_tags":
        return {
          ...item,
          dietary_tags: intent.value === "" ? [] : intent.value.split(","),
        };

      case "claim_quantity": {
        const qty = Number.parseInt(intent.value, 10);
        if (!Number.isFinite(qty) || qty <= 0) return item;
        return {
          ...item,
          claims: item.claims.map((c) =>
            c.id === intent.claimId ? { ...c, quantity_claimed: qty } : c,
          ),
        };
      }

      case "unclaim": {
        const claims = item.claims.filter((c) => c.id !== intent.claimId);
        return {
          ...item,
          claims,
          status: claims.length === 0 ? "unclaimed" : item.status,
        };
      }

      case "claim": {
        if (!self) return item;
        const claims = [
          makeOptimisticClaim(item.id, "claim", self, intent.quantity, intent.claimKind),
          ...item.claims,
        ];
        return {
          ...item,
          claims,
          status: item.status === "unclaimed" ? "claimed" : item.status,
        };
      }

      case "assign": {
        if (item.claims.some((c) => c.trip_member_id === intent.memberId)) {
          return item;
        }
        const claims = [
          makeOptimisticClaim(
            item.id,
            "assign",
            { id: intent.memberId, display_name: intent.memberName, avatar_color: intent.memberColor },
            1,
            "assigned",
          ),
          ...item.claims,
        ];
        return {
          ...item,
          claims,
          status: item.status === "unclaimed" ? "claimed" : item.status,
        };
      }

      case "accept_offer": {
        const offer = item.claims.find((c) => c.id === intent.claimId);
        if (!offer) return item;
        const existingAssigned = item.claims.find(
          (c) => c.trip_member_id === offer.trip_member_id && c.kind === "assigned",
        );
        const claims = existingAssigned
          ? item.claims
              .filter((c) => c.id !== offer.id)
              .map((c) =>
                c.id === existingAssigned.id
                  ? { ...c, quantity_claimed: c.quantity_claimed + offer.quantity_claimed }
                  : c,
              )
          : item.claims.map((c) =>
              c.id === offer.id ? { ...c, kind: "assigned" as const } : c,
            );
        return {
          ...item,
          claims,
          status: item.status === "unclaimed" ? "claimed" : item.status,
        };
      }

      case "convert_claim": {
        const claim = item.claims.find((c) => c.id === intent.claimId);
        if (!claim) return item;
        const newKind: ItemClaim["kind"] =
          claim.kind === "assigned" ? "offer" : "assigned";
        // Same merge-or-flip shape as accept_offer above, just symmetric —
        // a claim of the target kind for this member/item already existing
        // is the same edge case accept_offer folds away, just approached
        // from the other direction.
        const existing = item.claims.find(
          (c) => c.trip_member_id === claim.trip_member_id && c.kind === newKind,
        );
        const claims = existing
          ? item.claims
              .filter((c) => c.id !== claim.id)
              .map((c) =>
                c.id === existing.id
                  ? { ...c, quantity_claimed: c.quantity_claimed + claim.quantity_claimed }
                  : c,
              )
          : item.claims.map((c) =>
              c.id === claim.id ? { ...c, kind: newKind } : c,
            );
        return {
          ...item,
          claims,
          status: item.status === "unclaimed" ? "claimed" : item.status,
        };
      }

      case "confirm_provisional": {
        return {
          ...item,
          claims: item.claims.map((c) =>
            c.id === intent.claimId ? { ...c, provisional: false } : c,
          ),
        };
      }

      case "course":
        return { ...item, course: intent.value || null };

      case "arrival":
        return { ...item, arrival_state: intent.value || null };

      default:
        return item;
    }
  });
}

/** Strips any optimistic placeholders, then folds in the RPC's authoritative
 * claim row (if any) — replacing a matching id or appending. Shared by every
 * kind whose RPC returns a `{item, claim}`-shaped side effect. */
function mergeClaimIntoClaims(
  claims: ItemWithClaims["claims"],
  claim: ItemClaim | null | undefined,
  self: SelfMember | null,
): ItemWithClaims["claims"] {
  const withoutOptimistic = claims.filter((c) => !c.id.startsWith(OPTIMISTIC_PREFIX));
  if (!claim) return withoutOptimistic;

  const knownMember =
    claims.find((c) => c.trip_member_id === claim.trip_member_id)?.member ??
    (self && self.id === claim.trip_member_id
      ? { id: self.id, display_name: self.display_name, avatar_color: self.avatar_color }
      : { id: claim.trip_member_id, display_name: "", avatar_color: null });
  const withMember = { ...claim, member: knownMember };
  const idx = withoutOptimistic.findIndex((c) => c.id === claim.id);
  return idx >= 0
    ? withoutOptimistic.map((c, i) => (i === idx ? withMember : c))
    : [...withoutOptimistic, withMember];
}

/**
 * Replaces the optimistic guess with the RPC's authoritative return —
 * migration 0075, the captain's decision
 * (`wpt-live-sync-design/decisions/tier2-reconciliation.md`): the RPC
 * reports back everything it affected, so this never has to re-derive
 * "packing implies claiming" or the `unclaim_item` status-reset rule itself.
 *
 * The returned `item_claims` row has no joined `member` — carried forward
 * from whatever local copy already has it (the optimistic placeholder this
 * is replacing, most of the time), falling back to `self` only if this is
 * the very first thing to know about that member.
 *
 * Dispatches on `intent.kind` rather than sniffing `result`'s shape — the
 * caller already knows which RPC ran and thus which of the three jsonb
 * shapes (or two bare-row shapes, `set_item_gear`/`set_claim_quantity`) to
 * expect.
 */
export function reconcileTick(
  lists: ListWithItems[],
  intent: TickIntent,
  result: TickRpcResult,
  self: SelfMember | null,
): ListWithItems[] {
  switch (intent.kind) {
    case "status":
    case "claim":
    case "assign":
    case "confirm_provisional": {
      const r = result as ItemClaimRpcResult;
      if (!r.item) return lists;
      const updated = upsertItem(lists, intent.itemId, (item) => ({
        ...item,
        ...r.item,
        claims: mergeClaimIntoClaims(item.claims, r.claim, self),
      }));
      if (updated !== lists) return updated;
      return insertIfMissing(lists, intent.itemId, r.item, soleClaimForInsert(r.claim, self));
    }

    case "accept_offer": {
      const r = result as AcceptOfferRpcResult;
      if (!r.item) return lists;
      const updated = upsertItem(lists, intent.itemId, (item) => {
        const claims = r.deleted_offer_id
          ? item.claims.filter((c) => c.id !== r.deleted_offer_id)
          : item.claims;
        return {
          ...item,
          ...r.item,
          claims: mergeClaimIntoClaims(claims, r.claim, self),
        };
      });
      if (updated !== lists) return updated;
      return insertIfMissing(lists, intent.itemId, r.item, soleClaimForInsert(r.claim, self));
    }

    case "convert_claim": {
      const r = result as ConvertClaimRpcResult;
      if (!r.item) return lists;
      return upsertItem(lists, intent.itemId, (item) => {
        const claims = r.deleted_claim_id
          ? item.claims.filter((c) => c.id !== r.deleted_claim_id)
          : item.claims;
        return {
          ...item,
          ...r.item,
          claims: mergeClaimIntoClaims(claims, r.claim, self),
        };
      });
    }

    case "charge":
    case "for_member":
    case "category":
    case "quantity":
    case "quantity_delta":
    case "quantity_unset":
    case "pack_last":
    case "to_buy":
    case "dietary_tags":
    case "course":
    case "arrival": {
      const r = result as ItemOnlyRpcResult;
      if (!r.item) return lists;
      const updated = upsertItem(lists, intent.itemId, (item) => ({
        ...item,
        ...r.item,
        claims: mergeClaimIntoClaims(item.claims, undefined, self),
      }));
      if (updated !== lists) return updated;
      return insertIfMissing(lists, intent.itemId, r.item, []);
    }

    case "is_gear": {
      const item = result as Item;
      const updated = upsertItem(lists, intent.itemId, (cur) => ({
        ...cur,
        ...item,
        claims: mergeClaimIntoClaims(cur.claims, undefined, self),
      }));
      if (updated !== lists) return updated;
      return insertIfMissing(lists, intent.itemId, item, []);
    }

    case "claim_quantity": {
      const claim = result as ItemClaim;
      return upsertItem(lists, intent.itemId, (item) => {
        const idx = item.claims.findIndex((c) => c.id === claim.id);
        if (idx === -1) return item;
        const withMember = { ...claim, member: item.claims[idx].member };
        return {
          ...item,
          claims: item.claims.map((c, i) => (i === idx ? withMember : c)),
        };
      });
    }

    case "unclaim": {
      const r = result as UnclaimRpcResult;
      if (!r.item) return lists;
      // Only the claim actually being unclaimed — `r.claim_id` is the RPC's
      // own echo of `intent.claimId`, which already covers the one case a
      // blanket "drop every optimistic-prefixed claim" filter was guarding
      // against (unclaiming a claim whose own claim_item RPC hadn't
      // resolved yet, so `myClaim.id` was still an optimistic placeholder).
      // A blanket filter over-reaches: it also strips any OTHER optimistic
      // claim the same item happens to be carrying — e.g. a concurrent
      // "I have a spare" claim made in the same window as this unclaim —
      // wiping out a click that had nothing to do with this operation
      // (`wpt-spare-after-unclaim-bug`).
      const updated = upsertItem(lists, intent.itemId, (item) => ({
        ...item,
        ...r.item,
        claims: item.claims.filter((c) => c.id !== r.claim_id),
      }));
      if (updated !== lists) return updated;
      return insertIfMissing(lists, intent.itemId, r.item, []);
    }

    default:
      return lists;
  }
}

// --- Phase 3: live sync — reconciling incoming realtime.send broadcasts ----
//
// The shape every Tier-1 RPC (0078) sends: `{ op, mutation_id, ...whatever
// that RPC's own jsonb result already carried }`. Reusing the RPC's existing
// result shape (rather than inventing a second payload shape per op) is why
// this needs only one generic reconciler instead of one per RPC.

/** The `payload` of a `realtime.send` broadcast on a `trip:`/`member:` topic
 * (report §2.5, migration 0078). Every field beyond `op`/`mutation_id` is
 * optional because different ops populate different subsets — mirroring
 * exactly what each RPC's own jsonb return already contains. */
export interface BroadcastPayload {
  op: string;
  mutation_id: string | null;
  item?: Item | null;
  claim?: ItemClaim | null;
  deleted_offer_id?: string | null;
  /** `convert_claim_kind`'s own merge-away case (0110) — same shape as
   * `deleted_offer_id` above, named separately since the source row isn't
   * necessarily an offer (it can be either kind, converting to the other). */
  deleted_claim_id?: string | null;
  claim_id?: string;
  item_id?: string;
  message?: TripMessage;
  /** Dinner-only. Old clients ignore it: there is no item id on this op. */
  dinner?: unknown;
}

/** True when `incoming` is not newer than what's already local — migration
 * 0076's `updated_at` is what makes this answerable at all; without it, two
 * households mutating inside one delivery window have no way to tell which
 * write should win (report §3.3). */
function isStale(localUpdatedAt: string | undefined, incomingUpdatedAt: string | undefined): boolean {
  if (!localUpdatedAt || !incomingUpdatedAt) return false;
  return incomingUpdatedAt < localUpdatedAt;
}

/**
 * Applies one incoming broadcast to local state. Call only after the
 * subscriber has already dropped messages whose `mutation_id` matches one of
 * its own recent dispatches (echo dedup lives in `TripStoreProvider`, not
 * here, since it needs a mutable in-flight set the pure reconciler shouldn't
 * own).
 */
export function reconcileBroadcast(
  lists: ListWithItems[],
  payload: BroadcastPayload,
): ListWithItems[] {
  if (payload.op === "delete_item") {
    const targetId = payload.item_id;
    if (!targetId) return lists;
    let changed = false;
    const next = lists.map((list) => {
      if (!list.items.some((it) => it.id === targetId)) return list;
      changed = true;
      return { ...list, items: list.items.filter((it) => it.id !== targetId) };
    });
    return changed ? next : lists;
  }

  const itemId = payload.item?.id ?? payload.item_id;
  if (!itemId) return lists;

  const updated = upsertItem(lists, itemId, (item) => {
    if (payload.item && isStale(item.updated_at, payload.item.updated_at)) {
      // A more recent local write (this device's own optimistic reconcile,
      // or an earlier broadcast) already reflects this item — an
      // out-of-order delivery must not regress it.
      return item;
    }

    let claims = item.claims;

    if (payload.deleted_offer_id) {
      claims = claims.filter((c) => c.id !== payload.deleted_offer_id);
    }
    if (payload.deleted_claim_id) {
      claims = claims.filter((c) => c.id !== payload.deleted_claim_id);
    }
    if (payload.op === "unclaim_item" && payload.claim_id) {
      claims = claims.filter((c) => c.id !== payload.claim_id);
    }

    if (payload.claim) {
      const claim = payload.claim;
      const existing = claims.find((c) => c.id === claim.id);
      if (!existing || !isStale(existing.updated_at, claim.updated_at)) {
        const knownMember =
          claims.find((c) => c.trip_member_id === claim.trip_member_id)?.member ??
          existing?.member ?? { id: claim.trip_member_id, display_name: "", avatar_color: null };
        const withMember = { ...claim, member: knownMember };
        const idx = claims.findIndex((c) => c.id === claim.id);
        claims = idx >= 0 ? claims.map((c, i) => (i === idx ? withMember : c)) : [...claims, withMember];
      }
    }

    return payload.item ? { ...item, ...payload.item, claims } : { ...item, claims };
  });
  if (updated !== lists || !payload.item) return updated;
  const claim = payload.claim;
  const claims = claim
    ? [{
        ...claim,
        member: {
          id: claim.trip_member_id,
          display_name: "",
          avatar_color: null,
        },
      }]
    : [];
  return insertIfMissing(lists, itemId, payload.item, claims);
}

/**
 * Folds a `post_message` broadcast into the store's `threads` map. Unlike
 * item/claim reconciliation there's no ordering ambiguity to resolve — a
 * message is an append, never an update to one already held — so this
 * doesn't need `updated_at` comparison.
 *
 * The author's `display_name`/`avatar_color` aren't in the broadcast payload
 * (trip_messages carries only `author_member_id`), so a message from someone
 * not already seen in this thread gets a blank placeholder until the next
 * full page load — the same known, accepted degradation `reconcileTick`
 * already has for an unrecognized claimant.
 */
export function reconcileBroadcastMessage(
  threads: Map<string, Thread>,
  message: TripMessage,
  myMemberId: string | null,
): Map<string, Thread> {
  const existing = threads.get(message.thread_key);
  if (existing?.messages.some((m) => m.id === message.id)) return threads;

  const knownAuthor = existing?.messages.find(
    (m) => m.author_member_id === message.author_member_id,
  )?.author;
  const withAuthor: MessageWithAuthor = {
    ...message,
    author: knownAuthor ?? {
      id: message.author_member_id,
      display_name: "",
      subgroup_id: null,
      avatar_color: null,
    },
  };

  const next = new Map(threads);
  next.set(message.thread_key, {
    key: message.thread_key,
    messages: [...(existing?.messages ?? []), withAuthor],
    unread: (existing?.unread ?? 0) + (message.author_member_id === myMemberId ? 0 : 1),
  });
  return next;
}
