import { describe, expect, it } from "vitest";
import { listStats } from "@/lib/items";
import {
  personalReadinessLabel,
  progressCount,
  progressLabel,
  progressWord,
} from "@/lib/progress";
import { makeClaim, makeItem } from "@/lib/test-helpers";

describe("shared coverage progress", () => {
  it("counts a commitment as group progress even when nothing is packed", () => {
    const covered = makeItem({
      status: "claimed",
      claims: [makeClaim({ kind: "assigned" })],
    });
    const open = makeItem();
    const stats = listStats([covered, open]);

    expect(stats.done).toBe(0);
    expect(stats.covered).toBe(1);
    expect(stats.gaps).toBe(1);
    expect(progressLabel(stats, { isGroupView: true, soloVerb: "packed" })).toBe(
      "1 / 2 covered",
    );
    expect(progressCount(stats, true)).toBe(1);
  });

  it("preserves literal packed progress for a solo checklist", () => {
    const packed = makeItem({ status: "packed", claims: [makeClaim()] });
    const open = makeItem();
    const stats = listStats([packed, open]);

    expect(progressLabel(stats, { isGroupView: false, soloVerb: "packed" })).toBe(
      "1 / 2 packed",
    );
    expect(progressCount(stats, false)).toBe(1);
  });

  it("does not mistake a packed-but-partial item for covered", () => {
    const partial = makeItem({
      status: "packed",
      quantity_needed: 3,
      claims: [makeClaim({ quantity_claimed: 1 })],
    });
    const stats = listStats([partial]);

    expect(stats.covered).toBe(0);
    expect(stats.gaps).toBe(1);
  });
});

describe("personal readiness wording", () => {
  const summary = { allMineCount: 3, outstanding: 2, listSpan: 1 };

  it("states the viewer's own remaining packing separately", () => {
    expect(
      personalReadinessLabel(summary, {
        isGroupTrip: true,
        isSelf: true,
        viewingName: "Sam",
        packVerb: "bring",
        packedAdj: "packed",
      }),
    ).toBe("2 of 3 still to pack on your plate across 1 list");
  });

  it("describes another member's plate without claiming to know readiness", () => {
    expect(
      personalReadinessLabel(summary, {
        isGroupTrip: true,
        isSelf: false,
        viewingName: "Sam",
        packVerb: "bring",
        packedAdj: "packed",
      }),
    ).toBe("3 things on Sam's plate across 1 list");
  });

  it("keeps solo packing wording", () => {
    expect(
      personalReadinessLabel(summary, {
        isGroupTrip: false,
        isSelf: true,
        viewingName: "Sam",
        packVerb: "pack",
        packedAdj: "packed",
      }),
    ).toBe("2 of 3 still to pack across 1 list");
  });
});

describe("progressWord", () => {
  it("is shared coverage on a group view", () => {
    expect(progressWord(true, "packed")).toBe("covered");
  });

  it("is the kind's own packed word on a solo or personal view", () => {
    expect(progressWord(false, "packed")).toBe("packed");
  });

  it("is exactly the word progressLabel ends with", () => {
    // The Trips & events focal gathering sets the fraction and the word at
    // different sizes, so the two must not drift apart.
    const stats = { total: 15, done: 4, covered: 11, gaps: 4 };
    for (const isGroupView of [true, false]) {
      const label = progressLabel(stats, { isGroupView, soloVerb: "packed" });
      expect(label.endsWith(progressWord(isGroupView, "packed"))).toBe(true);
      expect(label).toBe(
        `${progressCount(stats, isGroupView)} / ${stats.total} ${progressWord(isGroupView, "packed")}`,
      );
    }
  });
});
