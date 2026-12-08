import { describe, expect, it } from "vitest";
import {
  explicitJoinTargetLanding,
  firstContributionHref,
  firstContributionLanding,
  memberHasCommitment,
  shouldShowFirstContributionPrompt,
} from "@/lib/activation";
import { makeClaim, makeItem, makeList } from "@/lib/test-helpers";

describe("first contribution routing", () => {
  it("routes a sole shared list to the inline gap-filtered workspace", () => {
    const list = makeList({ id: "bring", items: [makeItem()] });
    expect(
      firstContributionLanding({
        tripId: "trip-1",
        lists: [list],
        memberId: "sam",
        memberSubgroupId: null,
        hasSubgroups: false,
      }),
    ).toBe("/trips/trip-1?filter=gaps");
  });

  it("routes a multi-list gathering to the most-needed list with the gap filter", () => {
    const small = makeList({ id: "small", items: [makeItem()] });
    const large = makeList({
      id: "large",
      items: [makeItem(), makeItem(), makeItem()],
    });
    expect(
      firstContributionLanding({
        tripId: "trip-1",
        lists: [small, large],
        memberId: "sam",
        memberSubgroupId: null,
        hasSubgroups: false,
      }),
    ).toBe("/trips/trip-1/lists/large?filter=gaps");
  });

  it("preserves an existing deep-link target ahead of onboarding", () => {
    expect(
      explicitJoinTargetLanding("trip-1", {
        kind: "item",
        itemId: "item-1",
        listId: "list-1",
      }),
    ).toBe("/trips/trip-1/lists/list-1?item=item-1");
  });

  it("preserves the ordinary trip landing when a preassigned commitment already exists", () => {
    const list = makeList({
      items: [
        makeItem({
          claims: [makeClaim({ trip_member_id: "sam", kind: "assigned" })],
        }),
      ],
    });
    expect(memberHasCommitment([list], "sam")).toBe(true);
    expect(
      firstContributionLanding({
        tripId: "trip-1",
        lists: [list],
        memberId: "sam",
        memberSubgroupId: null,
        hasSubgroups: false,
      }),
    ).toBe("/trips/trip-1");
  });

  it("makes the existing first-run action literal", () => {
    expect(
      firstContributionHref({
        tripId: "trip-1",
        listId: "bring",
        inlineListId: "bring",
      }),
    ).toBe("/trips/trip-1?filter=gaps");
  });
});

describe("first contribution prompt", () => {
  it("shows only for a new non-owner with an open gap", () => {
    expect(
      shouldShowFirstContributionPrompt({
        isOwner: false,
        ended: false,
        hasCommitment: false,
        hasGapList: true,
      }),
    ).toBe(true);
  });

  it("self-dismisses as soon as the first committed claim reaches live state", () => {
    const before = makeList({ items: [makeItem()] });
    const after = makeList({
      items: [
        makeItem({
          claims: [makeClaim({ trip_member_id: "sam", kind: "assigned" })],
        }),
      ],
    });
    expect(
      shouldShowFirstContributionPrompt({
        isOwner: false,
        ended: false,
        hasCommitment: memberHasCommitment([before], "sam"),
        hasGapList: true,
      }),
    ).toBe(true);
    expect(
      shouldShowFirstContributionPrompt({
        isOwner: false,
        ended: false,
        hasCommitment: memberHasCommitment([after], "sam"),
        hasGapList: true,
      }),
    ).toBe(false);
  });

  it("does not treat an offer or provisional carry-over as the first commitment", () => {
    const list = makeList({
      items: [
        makeItem({
          claims: [makeClaim({ trip_member_id: "sam", kind: "offer" })],
        }),
      ],
    });
    const provisional = makeList({
      items: [
        makeItem({
          claims: [
            makeClaim({
              trip_member_id: "sam",
              kind: "assigned",
              provisional: true,
            }),
          ],
        }),
      ],
    });
    expect(memberHasCommitment([list], "sam")).toBe(false);
    expect(memberHasCommitment([provisional], "sam")).toBe(false);
  });
});
