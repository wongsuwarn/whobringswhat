import { describe, expect, it } from "vitest";
import { comingLine, focalNarrative } from "./focal";
import type { ItemWithClaims } from "@/types/models";

const NO_RESIDUE = { toBuy: 0, needsCharge: 0, packLast: 0 };

let seq = 0;

function item(
  name: string,
  over: Partial<ItemWithClaims> = {},
  claims: {
    member: string;
    name?: string;
    kind?: "assigned" | "offer";
    qty?: number;
    at?: string;
    provisional?: boolean;
  }[] = [],
): ItemWithClaims {
  seq += 1;
  return {
    id: `item-${seq}`,
    list_id: "list-1",
    name,
    category: null,
    quantity_needed: 1,
    notes: null,
    status: "unclaimed",
    sort_order: seq,
    created_by: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    for_member_id: null,
    charge_state: null,
    pack_last: false,
    to_buy: false,
    is_gear: false,
    borrowed_from: null,
    borrowed_returned_at: null,
    dietary_tags: [],
    item_photo_url: null,
    item_photo_path: null,
    last_changed_by: null,
    last_changed_at: null,
    last_changed_field: null,
    gear_photo_url: null,
    gear_photo_path: null,
    ...over,
    claims: claims.map((c, i) => ({
      id: `claim-${seq}-${i}`,
      item_id: `item-${seq}`,
      trip_member_id: c.member,
      quantity_claimed: c.qty ?? 1,
      kind: c.kind ?? "assigned",
      returned_at: null,
      created_at: c.at ?? "2026-01-01T00:00:00Z",
      updated_at: c.at ?? "2026-01-01T00:00:00Z",
      provisional: c.provisional ?? false,
      member: {
        id: c.member,
        display_name: c.name ?? c.member,
        avatar_color: null,
      },
    })),
  } as ItemWithClaims;
}

const MEMBERS = [
  { id: "me", display_name: "Priya Shah" },
  { id: "nadia", display_name: "Nadia Okonkwo" },
  { id: "sophie", display_name: "Sophie Bell" },
  { id: "callum", display_name: "Callum Reid" },
];

const upcomingGroup = {
  members: MEMBERS,
  phase: "upcoming" as const,
  isGroupTrip: true,
  residue: NO_RESIDUE,
  currentMemberId: "me",
};

function text(segments: ReturnType<typeof focalNarrative>): string {
  return (segments ?? []).map((s) => s.text).join("");
}

describe("focalNarrative", () => {
  it("names who's got something and what's still open", () => {
    const items = [
      item("Tent", {}, [{ member: "nadia", name: "Nadia Okonkwo" }]),
      item("Camping stove"),
    ];
    const out = focalNarrative({ items, ...upcomingGroup });
    expect(text(out)).toBe("Nadia's got the tent; the camping stove's still open.");
    // Only the open half is tinted — the covered half is a plain fact.
    expect(out?.filter((s) => s.tone === "gap").map((s) => s.text)).toEqual([
      "the camping stove's still open",
    ]);
  });

  it("says nothing when nobody has committed to anything", () => {
    // GapSignal already says "nothing claimed yet"; repeating it would make
    // an untouched plan look like a problem.
    expect(
      focalNarrative({ items: [item("Tent"), item("Stove")], ...upcomingGroup }),
    ).toBeNull();
  });

  it("closes the sentence when there is no open gap left", () => {
    const items = [item("Tent", {}, [{ member: "nadia", name: "Nadia Okonkwo" }])];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "Nadia's got the tent, and nothing's left open.",
    );
  });

  it("never names the viewer's own commitment", () => {
    // Their own bag is the separate "N of yours still to pack" line.
    const items = [item("Tent", {}, [{ member: "me", name: "Priya Shah" }]), item("Stove")];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "The stove's still open.",
    );
  });

  it("skips a split commitment rather than picking a winner", () => {
    const items = [
      item("Chairs", { quantity_needed: 4 }, [
        { member: "sophie", name: "Sophie Bell", qty: 2 },
        { member: "callum", name: "Callum Reid", qty: 2 },
      ]),
      item("Stove"),
    ];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "The stove's still open.",
    );
  });

  it("ignores an offer and a provisional claim, which close no gap", () => {
    const items = [
      // A real commitment, so the plan isn't "nothing claimed yet"...
      item("Tent", {}, [{ member: "callum", name: "Callum Reid" }]),
      // ...and neither of these can stand in for one.
      item("Gazebo", {}, [
        { member: "nadia", name: "Nadia Okonkwo", kind: "offer" },
      ]),
      item("Kettle", {}, [
        { member: "sophie", name: "Sophie Bell", provisional: true },
      ]),
    ];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "Callum's got the tent; the gazebo's still open.",
    );
  });

  it("prefers the most recent commitment, so the line moves with the plan", () => {
    const items = [
      item("Tent", {}, [{ member: "nadia", name: "Nadia Okonkwo", at: "2026-01-01T09:00:00Z" }]),
      item("Cool-bag", {}, [{ member: "sophie", name: "Sophie Bell", at: "2026-02-01T09:00:00Z" }]),
      item("Stove"),
    ];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "Sophie's got the cool-bag; the stove's still open.",
    );
  });

  it("leaves an initialism's capitals alone mid-sentence", () => {
    const items = [item("BBQ", {}, [{ member: "nadia", name: "Nadia Okonkwo" }])];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "Nadia's got the BBQ, and nothing's left open.",
    );
  });

  it("drops the article for a name that owns its own determiner", () => {
    // "the dad's tent's still open" fails the read-it-aloud bar.
    const items = [
      item("Cool-bag", {}, [{ member: "nadia", name: "Nadia Okonkwo" }]),
      item("Dad's tent"),
    ];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "Nadia's got the cool-bag; Dad's tent is still open.",
    );
  });

  it("keeps a possessive name intact when it's the covered half too", () => {
    const items = [
      item("Sophie's walking boots", {}, [
        { member: "nadia", name: "Nadia Okonkwo" },
      ]),
      item("Stove"),
    ];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "Nadia's got Sophie's walking boots; the stove's still open.",
    );
  });

  it("opens the sentence with a capital when only the open half is left", () => {
    const items = [
      item("Cool-bag", {}, [{ member: "me", name: "Priya Shah" }]),
      item("Dad's tent"),
    ];
    expect(text(focalNarrative({ items, ...upcomingGroup }))).toBe(
      "Dad's tent is still open.",
    );
  });

  it("reads out the grab-on-the-way-out pile once it's happening", () => {
    const items = [
      item("Ice", { pack_last: true }),
      item("Salad", { pack_last: true }),
      item("Speaker", { pack_last: true }),
      item("Cool-bag", { pack_last: true }),
    ];
    expect(
      text(
        focalNarrative({
          items,
          members: MEMBERS,
          phase: "current",
          isGroupTrip: true,
          residue: { ...NO_RESIDUE, packLast: 4 },
          currentMemberId: "me",
        }),
      ),
    ).toBe("Grab on the way out: cool-bag, ice, salad and 1 more.");
  });

  it("is warm, not empty, on the day when everything is covered", () => {
    const items = [item("Tent", {}, [{ member: "nadia", name: "Nadia Okonkwo" }])];
    expect(
      text(
        focalNarrative({
          items,
          members: MEMBERS,
          phase: "current",
          isGroupTrip: true,
          residue: NO_RESIDUE,
          currentMemberId: "me",
        }),
      ),
    ).toBe("Everything's covered — have a good one.");
  });

  it("stays silent on a solo trip, where coverage vocabulary doesn't exist", () => {
    const items = [item("Tent"), item("Stove")];
    expect(
      focalNarrative({ ...upcomingGroup, items, isGroupTrip: false }),
    ).toBeNull();
  });

  it("skips items nobody needs any more", () => {
    const items = [
      item("Tent", { status: "not_needed" }),
      item("Stove", { status: "not_needed" }),
    ];
    expect(focalNarrative({ items, ...upcomingGroup })).toBeNull();
  });
});

describe("comingLine", () => {
  const m = (id: string, display_name: string) => ({ id, display_name });

  it("puts the viewer first, then everyone else by first name", () => {
    expect(
      comingLine([m("me", "Priya Shah"), m("n", "Nadia Okonkwo"), m("s", "Sophie Bell")], "me"),
    ).toBe("You, Nadia, Sophie");
  });

  it("counts the rest once the list would run long", () => {
    const members = ["a", "b", "c", "d", "e", "f"].map((id, i) =>
      m(id, `Person${i}`),
    );
    expect(comingLine(members, "a")).toBe("You, Person1, Person2, Person3 & 2 more");
  });

  it("says nothing when there is nobody else to name", () => {
    expect(comingLine([m("me", "Priya")], "me")).toBeNull();
  });

  it("copes with a viewer who isn't a member", () => {
    expect(comingLine([m("a", "Ana"), m("b", "Bo")], null)).toBe("Ana, Bo");
  });

  it("disambiguates only the first names that actually collide", () => {
    expect(
      comingLine(
        [m("a", "Nadia Okonkwo"), m("b", "Nadia Bell"), m("c", "Sophie Reid")],
        null,
      ),
    ).toBe("Nadia O., Nadia B., Sophie");
  });
});
