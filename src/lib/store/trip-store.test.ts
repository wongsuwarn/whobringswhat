import { describe, expect, it } from "vitest";
import { applyOptimisticTick, reconcileTick, type SelfMember } from "@/lib/store/trip-store";
import { makeClaim, makeItem } from "@/lib/test-helpers";
import type { ListWithItems } from "@/types/models";

function makeLists(item: ReturnType<typeof makeItem>): ListWithItems[] {
  return [
    {
      id: "list-1",
      trip_id: "trip-1",
      name: "Packing",
      kind: "custom",
      subgroup_id: null,
      owner_member_id: null,
      forked_from_template_id: null,
      sort_order: 0,
      created_at: "2026-01-01T00:00:00Z",
      items: [item],
    },
  ];
}

const self: SelfMember = { id: "member-1", display_name: "You", avatar_color: null };

describe("claim/accept/assign — on-conflict claim result", () => {
  it("keeps the optimistic chip when the RPC's own claim comes back non-null (the always-DO-UPDATE case)", () => {
    const item = makeItem({ status: "unclaimed", claims: [] });
    const optimistic = applyOptimisticTick(
      makeLists(item),
      { kind: "claim", itemId: item.id, claimKind: "assigned", quantity: 1, label: "claim it" },
      self,
    );
    const optimisticItem = optimistic[0].items[0];
    expect(optimisticItem.claims).toHaveLength(1);
    expect(optimisticItem.claims[0].id).toMatch(/^optimistic-/);

    // Reclaiming the same item (already claimed) — claim_item's `on conflict
    // ... do update ... returning` always yields a row, never null, so the
    // reconcile must replace the optimistic placeholder with a real claim,
    // not silently drop it.
    const realClaim = makeClaim({
      id: "claim-real-1",
      item_id: item.id,
      trip_member_id: self.id,
      quantity_claimed: 1,
      kind: "assigned",
      member: self,
    });
    const reconciled = reconcileTick(
      optimistic,
      { kind: "claim", itemId: item.id, claimKind: "assigned", quantity: 1, label: "claim it" },
      { item: { ...item, status: "claimed" }, claim: realClaim },
      self,
    );
    const finalItem = reconciled[0].items[0];
    expect(finalItem.claims).toHaveLength(1);
    expect(finalItem.claims[0].id).toBe("claim-real-1");
    expect(finalItem.status).toBe("claimed");
  });

  it("assign paints a placeholder claim for the target member, not self", () => {
    const item = makeItem({ status: "unclaimed", claims: [] });
    const optimistic = applyOptimisticTick(
      makeLists(item),
      {
        kind: "assign",
        itemId: item.id,
        memberId: "member-2",
        memberName: "Priya",
        memberColor: null,
        label: "hand to Priya",
      },
      self,
    );
    const claims = optimistic[0].items[0].claims;
    expect(claims).toHaveLength(1);
    expect(claims[0].trip_member_id).toBe("member-2");
    expect(claims[0].member.display_name).toBe("Priya");
  });

  it("accept_offer merges an offer into an existing commitment and drops the offer", () => {
    const offer = makeClaim({ id: "offer-1", trip_member_id: "member-2", kind: "offer", quantity_claimed: 1 });
    const assigned = makeClaim({ id: "assigned-1", trip_member_id: "member-2", kind: "assigned", quantity_claimed: 2 });
    const item = makeItem({ status: "claimed", claims: [assigned, offer] });

    const reconciled = reconcileTick(
      makeLists(item),
      { kind: "accept_offer", itemId: item.id, claimId: offer.id, label: "accept" },
      {
        item,
        claim: { ...assigned, quantity_claimed: 3 },
        deleted_offer_id: offer.id,
      },
      self,
    );
    const claims = reconciled[0].items[0].claims;
    expect(claims).toHaveLength(1);
    expect(claims[0].id).toBe("assigned-1");
    expect(claims[0].quantity_claimed).toBe(3);
  });
});

describe("unclaim", () => {
  it("resets status to unclaimed once the last claim is removed", () => {
    const claim = makeClaim({ id: "claim-1", trip_member_id: self.id, kind: "assigned" });
    const item = makeItem({ status: "packed", claims: [claim] });

    const optimistic = applyOptimisticTick(
      makeLists(item),
      { kind: "unclaim", itemId: item.id, claimId: claim.id, label: "unclaim" },
      self,
    );
    expect(optimistic[0].items[0].status).toBe("unclaimed");
    expect(optimistic[0].items[0].claims).toHaveLength(0);

    const reconciled = reconcileTick(
      optimistic,
      { kind: "unclaim", itemId: item.id, claimId: claim.id, label: "unclaim" },
      { claim_id: claim.id, item_id: item.id, item: { ...item, status: "unclaimed" } },
      self,
    );
    expect(reconciled[0].items[0].claims).toHaveLength(0);
    expect(reconciled[0].items[0].status).toBe("unclaimed");
  });

  it("is a no-op when the RPC silently refuses (not the caller's own claim)", () => {
    const claim = makeClaim({ id: "claim-1", trip_member_id: "member-2", kind: "assigned" });
    const item = makeItem({ status: "claimed", claims: [claim] });
    const lists = makeLists(item);

    const reconciled = reconcileTick(
      lists,
      { kind: "unclaim", itemId: item.id, claimId: claim.id, label: "remove" },
      { claim_id: claim.id, item_id: item.id, item: null },
      self,
    );
    expect(reconciled).toBe(lists);
  });

  it("doesn't wipe an unrelated optimistic claim still in flight on the same item (wpt-spare-after-unclaim-bug)", () => {
    // "I can't anymore" on a real commitment, then "I have a spare" before
    // the unclaim's own RPC resolves: the offer's optimistic placeholder is
    // still on the item when unclaim's reconcile runs. A blanket
    // "strip every optimistic-prefixed claim" filter used to wipe that
    // unrelated placeholder out from under the second click.
    const claim = makeClaim({ id: "claim-1", trip_member_id: self.id, kind: "assigned" });
    const item = makeItem({ status: "claimed", claims: [claim] });

    const afterUnclaimOptimistic = applyOptimisticTick(
      makeLists(item),
      { kind: "unclaim", itemId: item.id, claimId: claim.id, label: "I can't anymore" },
      self,
    );
    const afterOfferOptimistic = applyOptimisticTick(
      afterUnclaimOptimistic,
      { kind: "claim", itemId: item.id, claimKind: "offer", quantity: 1, label: "I have a spare" },
      self,
    );
    const offerClaim = afterOfferOptimistic[0].items[0].claims[0];
    expect(offerClaim.id).toMatch(/^optimistic-/);

    // unclaim_item's own RPC resolves first, while the offer's claim_item
    // RPC is still in flight.
    const reconciled = reconcileTick(
      afterOfferOptimistic,
      { kind: "unclaim", itemId: item.id, claimId: claim.id, label: "I can't anymore" },
      { claim_id: claim.id, item_id: item.id, item: { ...item, status: "claimed" } },
      self,
    );
    const claims = reconciled[0].items[0].claims;
    expect(claims).toHaveLength(1);
    expect(claims[0].id).toBe(offerClaim.id);
    expect(claims[0].kind).toBe("offer");
  });
});

describe("category toggle", () => {
  it("clears the category when re-tapping the item's current category", () => {
    const item = makeItem({ category: "Kitchen" });
    const optimistic = applyOptimisticTick(
      makeLists(item),
      { kind: "category", itemId: item.id, value: "Kitchen", label: "toggle" },
      self,
    );
    expect(optimistic[0].items[0].category).toBeNull();
  });

  it("sets a new category when tapping a different chip", () => {
    const item = makeItem({ category: "Kitchen" });
    const optimistic = applyOptimisticTick(
      makeLists(item),
      { kind: "category", itemId: item.id, value: "Sleeping", label: "toggle" },
      self,
    );
    expect(optimistic[0].items[0].category).toBe("Sleeping");
  });
});

describe("claim_quantity", () => {
  it("updates the matching claim's quantity, preserving its member join", () => {
    const claim = makeClaim({ id: "claim-1", trip_member_id: self.id, quantity_claimed: 1, member: self });
    const item = makeItem({ claims: [claim] });

    const reconciled = reconcileTick(
      makeLists(item),
      { kind: "claim_quantity", itemId: item.id, claimId: claim.id, value: "3", label: "update" },
      { ...claim, quantity_claimed: 3 },
      self,
    );
    const claims = reconciled[0].items[0].claims;
    expect(claims[0].quantity_claimed).toBe(3);
    expect(claims[0].member).toEqual(self);
  });
});
