import { describe, expect, it } from "vitest";
import {
  calendarDaysUntil,
  confirmedHeadcount,
  confirmedRsvpFits,
  dinnerBalance,
  dinnerContentRights,
  dinnerNameError,
  dinnerServesError,
  isOverFull,
  isUnderEighty,
  isUnderHalf,
  probableHeadcount,
  type DinnerBalanceInput,
  type DinnerDish,
  type DinnerRole,
  type HeadcountMember,
} from "@/lib/dinner";

const TODAY = "2026-10-23";

function member(
  id: string,
  attendance: HeadcountMember["attendance"],
  extras: { adults?: number; kids?: number } = {},
): HeadcountMember {
  return {
    id,
    attendance,
    extraAdults: extras.adults ?? 0,
    extraKids: extras.kids ?? 0,
    isDependent: false,
  };
}

function dish(partial: Partial<DinnerDish> & Pick<DinnerDish, "id" | "name" | "course">): DinnerDish {
  return {
    quantityNeeded: null,
    dietaryTags: [],
    containsText: null,
    arrival: null,
    createdBy: null,
    claims: [],
    ...partial,
  };
}

function promise(
  id: string,
  memberId: string,
  quantity: number,
): DinnerDish["claims"][number] {
  return { memberId, quantity, kind: "assigned", provisional: false };
}

function friendsgiving(overrides: Partial<DinnerBalanceInput> = {}): DinnerBalanceInput {
  const members = [
    member("maya", "in", { adults: 1 }),
    member("jordan", "in", { adults: 1 }),
    member("priya", "in"),
    member("sam", "in", { adults: 1, kids: 1 }),
    member("ana", "in", { adults: 1 }),
    member("luis", "in"),
    member("dani", "in"),
    member("theo", "probably"),
  ];
  const items: DinnerDish[] = [
    dish({
      id: "turkey",
      name: "Roast turkey",
      course: "main",
      quantityNeeded: 12,
      arrival: "needs_oven",
      createdBy: "maya",
      claims: [promise("turkey", "maya", 12)],
    }),
    dish({
      id: "squash",
      name: "Roasted squash salad",
      course: "side",
      quantityNeeded: 5,
      dietaryTags: ["vegan", "gluten-free"],
      arrival: "ready_to_eat",
      createdBy: "dani",
      claims: [promise("squash", "dani", 5)],
    }),
    dish({
      id: "stuffing",
      name: "Stuffing",
      course: "side",
      quantityNeeded: 12,
      arrival: "needs_oven",
      createdBy: "maya",
    }),
    dish({
      id: "pecan",
      name: "Pecan pie",
      course: "dessert",
      quantityNeeded: 8,
      dietaryTags: ["vegetarian"],
      containsText: "nuts",
      arrival: "ready_to_eat",
      createdBy: "ana",
      claims: [promise("pecan", "ana", 8)],
    }),
    dish({
      id: "toffee",
      name: "Sticky toffee pudding",
      course: "dessert",
      quantityNeeded: 8,
      dietaryTags: ["vegetarian"],
      containsText: "dairy, eggs",
      arrival: "needs_oven",
      createdBy: "jordan",
      claims: [promise("toffee", "jordan", 8)],
    }),
    dish({
      id: "brownies",
      name: "Brownies",
      course: "dessert",
      quantityNeeded: 10,
      dietaryTags: ["vegetarian"],
      containsText: "dairy, eggs",
      arrival: "ready_to_eat",
      createdBy: "sam",
      claims: [promise("brownies", "sam", 10)],
    }),
    dish({
      id: "cider",
      name: "Apple cider",
      course: "drinks",
      quantityNeeded: 12,
      dietaryTags: ["vegan"],
      arrival: "needs_fridge",
      createdBy: "luis",
      claims: [promise("cider", "luis", 12)],
    }),
    dish({
      id: "plates",
      name: "Plates and cutlery",
      course: "essentials",
      quantityNeeded: 14,
      createdBy: "priya",
      claims: [promise("plates", "priya", 14)],
    }),
    dish({
      id: "ice",
      name: "Ice",
      course: "essentials",
      quantityNeeded: 2,
      arrival: "needs_freezer",
      createdBy: "maya",
    }),
  ];
  return {
    items,
    members,
    needs: [
      { memberId: "jordan", tag: "vegetarian" },
      { memberId: "priya", tag: "nut allergy" },
      { memberId: "dani", tag: "vegan" },
    ],
    roles: [],
    ovenCount: 1,
    startDate: "2026-11-26",
    startTimeLabel: "4pm",
    today: TODAY,
    ...overrides,
  };
}

describe("headcount", () => {
  it("counts confirmed parties and keeps probably separate", () => {
    const input = friendsgiving();
    expect(confirmedHeadcount(input.members)).toBe(12);
    expect(probableHeadcount(input.members)).toBe(1);
  });

  it("lets a confirmed party fill the max exactly and refuses one more", () => {
    const members = friendsgiving().members;
    expect(
      confirmedRsvpFits(members, 14, { attendance: "in", extraAdults: 1, extraKids: 0 }),
    ).toBe(true);
    expect(
      confirmedRsvpFits(members, 14, { attendance: "in", extraAdults: 2, extraKids: 0 }),
    ).toBe(false);
    expect(
      confirmedRsvpFits(members, 14, { attendance: "probably", extraAdults: 5, extraKids: 0 }),
    ).toBe(true);
  });

  it("frees a place when someone steps down to probably", () => {
    const members = friendsgiving().members;
    expect(
      confirmedRsvpFits(members, 12, {
        attendance: "probably",
        extraAdults: 1,
        extraKids: 0,
        replacingId: "jordan",
      }),
    ).toBe(true);
  });
});

describe("portion boundaries", () => {
  it("treats 150%, 50% and 80% as the safe side of each line", () => {
    expect(isOverFull(18, 12)).toBe(false);
    expect(isOverFull(19, 12)).toBe(true);
    expect(isUnderHalf(6, 12)).toBe(false);
    expect(isUnderHalf(5, 12)).toBe(true);
    expect(isUnderEighty(10, 12)).toBe(false);
    expect(isUnderEighty(9, 12)).toBe(true);
    expect(isOverFull(1, 0)).toBe(false);
    expect(isUnderEighty(0, 0)).toBe(false);
  });

  it("counts the three-day window by calendar date", () => {
    expect(calendarDaysUntil("2026-10-23", "2026-10-26")).toBe(3);
    expect(calendarDaysUntil("2026-10-23", "2026-10-27")).toBe(4);
    expect(calendarDaysUntil("2026-10-23", "2026-10-23")).toBe(0);
    expect(calendarDaysUntil("2026-10-23", "2026-10-22")).toBe(-1);
    expect(calendarDaysUntil("2026-10-23", "2026-11-26")).toBeGreaterThan(3);
  });
});

describe("Friendsgiving balance", () => {
  const view = dinnerBalance(friendsgiving());

  it("draws one bar per portion course and counts essentials apart", () => {
    expect(view.confirmed).toBe(12);
    expect(view.probable).toBe(1);
    expect(view.bars.map((bar) => [bar.label, bar.covered, bar.target])).toEqual([
      ["Mains", 12, 12],
      ["Sides", 5, 12],
      ["Puddings", 26, 12],
      ["Drinks", 12, 12],
    ]);
    expect(view.essentials).toEqual([
      { id: "plates", name: "Plates and cutlery", covered: 14, needed: 14 },
      { id: "ice", name: "Ice", covered: 0, needed: 2 },
    ]);
  });

  it("fires the four load warnings and stays quiet on short portions", () => {
    expect(view.warnings).toEqual([
      "Plenty of pudding, nothing green yet.",
      "Nothing yet for the vegan.",
      "Nothing yet for the vegetarian.",
      "One dish contains nuts; one guest is nut-free.",
      "Two things want the oven at 4pm.",
    ]);
    expect(view.warnings.join(" ")).not.toMatch(/safe/i);
  });

  it("names a backstop on the gap line and not as its own warning", () => {
    const withBackstop = dinnerBalance(
      friendsgiving({
        roles: [
          {
            id: "r1",
            memberId: "nadia",
            memberName: "Nadia",
            roleKind: "backstop",
            course: "side",
            label: null,
          },
        ],
      }),
    );
    expect(withBackstop.bars.find((bar) => bar.course === "side")?.gapLine).toBe(
      "Sides short by 7 — Nadia's backstopping",
    );
    expect(withBackstop.warnings.some((warning) => /backstop/i.test(warning))).toBe(false);
  });

  it("ignores an offered spare and a proposal when it counts portions and ovens", () => {
    const base = friendsgiving();
    const turkey = base.items[0];
    const view = dinnerBalance({
      ...base,
      items: [
        {
          ...turkey,
          claims: [
            ...turkey.claims,
            { memberId: "sam", quantity: 4, kind: "offer", provisional: false },
          ],
        },
        ...base.items.slice(1),
      ],
    });
    expect(view.bars.find((bar) => bar.course === "main")?.covered).toBe(12);
    expect(view.warnings).toContain("Two things want the oven at 4pm.");
  });
});

describe("warning boundaries", () => {
  function rows(
    pairs: [DinnerDish["course"], number][],
    extra: Partial<DinnerBalanceInput> = {},
  ): DinnerBalanceInput {
    return {
      items: pairs.map(([course, quantity], index) =>
        dish({
          id: `d${index}`,
          name: course ?? "dish",
          course,
          claims: quantity > 0 ? [promise(`d${index}`, "a", quantity)] : [],
          arrival: course === "main" ? "needs_oven" : null,
        }),
      ),
      members: [member("a", "in", { adults: 11 })],
      needs: [],
      roles: [],
      ovenCount: 2,
      startDate: null,
      startTimeLabel: null,
      today: TODAY,
      ...extra,
    };
  }

  it("does not call a plan lopsided when both courses sit on the boundary", () => {
    const view = dinnerBalance(
      rows([
        ["dessert", 18],
        ["side", 6],
      ]),
    );
    expect(view.warnings).toEqual([]);
  });

  it("fires lopsided once a course crosses either line", () => {
    const view = dinnerBalance(
      rows([
        ["dessert", 19],
        ["drinks", 5],
      ]),
    );
    expect(view.warnings).toEqual(["Plenty of pudding, not enough drinks yet."]);
  });

  it("counts a vegan main as covering vegetarians, and a vegan side as covering neither", () => {
    const covered = dinnerBalance({
      ...rows([["main", 6]]),
      items: [
        dish({
          id: "well",
          name: "Mushroom wellington",
          course: "main",
          dietaryTags: ["vegan", "vegetarian"],
          claims: [promise("well", "dani", 6)],
        }),
      ],
      needs: [
        { memberId: "dani", tag: "vegan" },
        { memberId: "jordan", tag: "vegetarian" },
      ],
    });
    expect(covered.warnings.filter((warning) => warning.startsWith("Nothing yet"))).toEqual([]);

    const sideOnly = dinnerBalance({
      ...rows([]),
      items: [
        dish({
          id: "squash",
          name: "Squash",
          course: "side",
          dietaryTags: ["vegan"],
          claims: [promise("squash", "dani", 5)],
        }),
      ],
      needs: [
        { memberId: "dani", tag: "vegan" },
        { memberId: "jordan", tag: "vegetarian" },
      ],
    });
    expect(sideOnly.warnings).toEqual([
      "Nothing yet for the vegan.",
      "Nothing yet for the vegetarian.",
    ]);
  });

  it("does not treat a nut-free tag with an empty contains as an allergen", () => {
    const view = dinnerBalance({
      ...rows([["main", 12]]),
      items: [
        dish({
          id: "pie",
          name: "Pie",
          course: "dessert",
          dietaryTags: ["nut-free"],
          containsText: "",
          claims: [promise("pie", "a", 8)],
        }),
      ],
      needs: [{ memberId: "priya", tag: "nut allergy" }],
    });
    expect(view.warnings.some((warning) => warning.includes("contains"))).toBe(false);
  });

  it("still warns when a dish says it contains nuts and is also tagged nut-free", () => {
    const view = dinnerBalance({
      ...rows([]),
      items: [
        dish({
          id: "pie",
          name: "Pie",
          course: "dessert",
          dietaryTags: ["nut-free"],
          containsText: "contains nuts",
          claims: [promise("pie", "a", 8)],
        }),
      ],
      members: [member("a", "in")],
      needs: [{ memberId: "priya", tag: "nut allergy" }],
    });
    expect(view.warnings).toContain("One dish contains nuts; one guest is nut-free.");
  });

  it("clashes only when promised oven dishes outnumber the ovens", () => {
    const twoOvens = dinnerBalance({
      ...friendsgiving(),
      ovenCount: 2,
    });
    expect(twoOvens.warnings.some((warning) => warning.includes("oven"))).toBe(false);

    const noTime = dinnerBalance({
      ...friendsgiving(),
      startTimeLabel: null,
    });
    expect(noTime.warnings).toContain("Two things want the oven.");
  });

  it("holds the short-portions warning until a date is inside three days", () => {
    const quiet = dinnerBalance(friendsgiving({ startDate: "2026-10-27" }));
    expect(quiet.warnings.some((warning) => warning.includes("short"))).toBe(false);

    const close = dinnerBalance(
      friendsgiving({
        startDate: "2026-10-26",
        roles: [
          {
            id: "r",
            memberId: "alex",
            memberName: "Alex",
            roleKind: "backstop",
            course: "side",
            label: null,
          } satisfies DinnerRole,
        ],
      }),
    );
    expect(close.warnings).toContain("Sides are 7 portions short — Alex's backstopping.");
  });

  it("uses a whole-dinner backstop on every short course", () => {
    const view = dinnerBalance(
      rows(
        [
          ["side", 5],
          ["drinks", 5],
        ],
        {
          startDate: "2026-10-25",
          roles: [
            {
              id: "r",
              memberId: "maya",
              memberName: "Maya",
              roleKind: "backstop",
              course: null,
              label: null,
            },
          ],
        },
      ),
    );
    expect(view.warnings).toContain("Sides are 7 portions short — Maya's backstopping.");
    expect(view.warnings).toContain("Drinks are 7 portions short — Maya's backstopping.");
  });

  it("names two and three backstops in one phrase", () => {
    const roles: DinnerRole[] = [
      { id: "a", memberId: "a", memberName: "Alex", roleKind: "backstop", course: "side", label: null },
      { id: "b", memberId: "b", memberName: "Jordan", roleKind: "backstop", course: "side", label: null },
    ];
    const two = dinnerBalance(rows([["side", 5]], { startDate: "2026-10-24", roles }));
    expect(two.bars[0]?.gapLine).toBe("Sides short by 7 — Alex and Jordan are backstopping");
    const three = dinnerBalance(
      rows([["side", 5]], {
        startDate: "2026-10-24",
        roles: [
          ...roles,
          { id: "c", memberId: "c", memberName: "Sam", roleKind: "backstop", course: null, label: null },
        ],
      }),
    );
    expect(three.bars[0]?.gapLine).toBe(
      "Sides short by 7 — Alex, Jordan and Sam are backstopping",
    );
  });

  it("shows only bars once every rule has cleared", () => {
    const fixed = dinnerBalance({
      ...friendsgiving(),
      ovenCount: 2,
      items: [
        dish({
          id: "turkey",
          name: "Roast turkey",
          course: "main",
          arrival: "needs_oven",
          dietaryTags: [],
          claims: [promise("turkey", "maya", 12)],
        }),
        dish({
          id: "well",
          name: "Mushroom wellington",
          course: "main",
          dietaryTags: ["vegan", "vegetarian"],
          arrival: "needs_hob",
          claims: [promise("well", "dani", 6)],
        }),
        dish({
          id: "squash",
          name: "Squash",
          course: "side",
          dietaryTags: ["vegan"],
          claims: [promise("squash", "dani", 5)],
        }),
        dish({
          id: "stuffing",
          name: "Stuffing",
          course: "side",
          arrival: "needs_oven",
          claims: [promise("stuffing", "alex", 12)],
        }),
        dish({
          id: "toffee",
          name: "Sticky toffee",
          course: "dessert",
          dietaryTags: ["vegetarian"],
          containsText: "dairy, eggs",
          arrival: "needs_hob",
          claims: [promise("toffee", "jordan", 8)],
        }),
        dish({
          id: "brownies",
          name: "Brownies",
          course: "dessert",
          dietaryTags: ["vegetarian"],
          containsText: "dairy, eggs",
          claims: [promise("brownies", "sam", 10)],
        }),
        dish({
          id: "cider",
          name: "Cider",
          course: "drinks",
          dietaryTags: ["vegan"],
          claims: [promise("cider", "luis", 12)],
        }),
      ],
      members: [...friendsgiving().members, member("alex", "in", { adults: 1 })],
      startDate: "2026-10-25",
    });
    expect(fixed.confirmed).toBe(14);
    expect(fixed.bars.map((bar) => [bar.course, bar.covered, bar.target])).toEqual([
      ["main", 18, 14],
      ["side", 17, 14],
      ["dessert", 18, 14],
      ["drinks", 12, 14],
    ]);
    expect(fixed.warnings).toEqual([]);
  });
});

describe("dinner permissions", () => {
  const actor = { memberId: "alex", isHost: false };
  const host = { memberId: "maya", isHost: true };

  it("lets camping defer to the existing list rule", () => {
    expect(
      dinnerContentRights(false, actor, {
        createdBy: "maya",
        claims: [promise("x", "maya", 1)],
      }),
    ).toBeNull();
  });

  it("lets the creator edit a dish, and the host only delete someone else's", () => {
    const promiseItem = {
      createdBy: "maya",
      claims: [promise("x", "alex", 8)],
    };
    expect(dinnerContentRights(true, actor, promiseItem)).toEqual({ edit: false, delete: false });
    expect(
      dinnerContentRights(true, actor, {
        createdBy: "maya",
        claims: [promise("x", "maya", 12)],
      }),
    ).toEqual({ edit: false, delete: false });
    expect(
      dinnerContentRights(true, host, {
        createdBy: "alex",
        claims: [promise("x", "alex", 8)],
      }),
    ).toEqual({ edit: false, delete: true });
    expect(
      dinnerContentRights(true, actor, { createdBy: "alex", claims: [] }),
    ).toEqual({ edit: true, delete: true });
    expect(
      dinnerContentRights(true, actor, {
        createdBy: "alex",
        claims: [{ memberId: "sam", quantity: 1, kind: "offer", provisional: false }],
      }),
    ).toEqual({ edit: true, delete: true });
    expect(
      dinnerContentRights(true, host, { createdBy: null, claims: [] }),
    ).toEqual({ edit: true, delete: true });
    expect(
      dinnerContentRights(true, actor, {
        createdBy: null,
        claims: [promise("x", "alex", 1)],
      }),
    ).toEqual({ edit: false, delete: false });
  });
});

describe("dinner input bounds", () => {
  it("refuses an empty, huge or non-positive contribution and keeps an emoji name", () => {
    expect(dinnerNameError("  ")).toBe("Give it a name.");
    expect(dinnerNameError("a".repeat(201))).toBe("That name is too long.");
    expect(dinnerNameError("a".repeat(500))).toBe("That name is too long.");
    expect(dinnerNameError("🎃 pie")).toBeNull();
    expect(dinnerServesError(0)).toBe("Portions need to be at least 1.");
    expect(dinnerServesError(-1)).toBe("Portions need to be at least 1.");
    expect(dinnerServesError(10_000)).toBe("That's more portions than a dinner can hold.");
    expect(dinnerServesError(12)).toBeNull();
  });
});
