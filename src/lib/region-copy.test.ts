import { describe, expect, it } from "vitest";
import {
  REGION_COPY,
  regionFromChoice,
  regionFromCountry,
} from "./region-copy";

describe("regionFromCountry", () => {
  it("maps Britain and Ireland to uk", () => {
    expect(regionFromCountry("GB")).toBe("uk");
    expect(regionFromCountry("gb")).toBe("uk");
    expect(regionFromCountry(" IE ")).toBe("uk");
  });

  it("maps every other country, and an unknown one, to us", () => {
    expect(regionFromCountry(null)).toBe("us");
    expect(regionFromCountry(undefined)).toBe("us");
    expect(regionFromCountry("")).toBe("us");
    expect(regionFromCountry("US")).toBe("us");
    expect(regionFromCountry("UK")).toBe("us");
    expect(regionFromCountry("FR")).toBe("us");
    expect(regionFromCountry("XX")).toBe("us");
  });
});

describe("regionFromChoice", () => {
  it("accepts only the two variants", () => {
    expect(regionFromChoice("uk")).toBe("uk");
    expect(regionFromChoice("us")).toBe("us");
    expect(regionFromChoice("GB")).toBe(null);
    expect(regionFromChoice("UK")).toBe(null);
    expect(regionFromChoice("uk ")).toBe(null);
    expect(regionFromChoice(null)).toBe(null);
    expect(regionFromChoice(undefined)).toBe(null);
  });
});

describe("region copy", () => {
  const uk = REGION_COPY.uk;
  const us = REGION_COPY.us;

  it("keeps layout-sensitive pairs the same length", () => {
    const pairs = [
      [uk.menuTitle, us.menuTitle],
      [uk.menuMeta, us.menuMeta],
      [uk.courseDessert, us.courseDessert],
      [uk.dishVeg, us.dishVeg],
      [uk.balanceWarning, us.balanceWarning],
      [uk.balanceHow, us.balanceHow],
      [uk.essentialsWhen, us.essentialsWhen],
      [uk.portionsMeta, us.portionsMeta],
      [uk.unit, us.unit],
    ] as const;
    for (const [left, right] of pairs) {
      expect(left.length).toBe(right.length);
    }
  });

  it("keeps the British examples on the UK side", () => {
    expect(uk.heroPromised).toBe("Nadia’s doing the roast potatoes");
    expect(uk.heroVeg).toBe("Three puddings — nobody’s doing a veg");
    expect(uk.menuTitle).toBe("Sunday lunch at Tom’s");
    expect(uk.dishSide).toBe("Roast potatoes");
    expect(uk.dishSweet3).toBe("Trifle");
    expect(uk.guestWhen).toBe("Thu 26 Nov · 4pm · Maya’s flat");
    expect(uk.balanceWarning).toBe("Plenty of pudding, nothing green yet.");
    expect(uk.venueLine).toContain("hob");
    expect(uk.occasions.startsWith("A Christmas")).toBe(true);
    expect(uk.occasions).toContain("the office do");
    expect(uk.courses.startsWith("Starters")).toBe(true);
    expect(uk.unit).toBe("portions");
  });

  it("reads as American English on the US side", () => {
    const blob = Object.values(us).join("\n");
    expect(us.menuTitle).toBe("Thanksgiving at Tom’s");
    expect(us.menuMeta.startsWith("Nov 26")).toBe(true);
    expect(us.dishSide).toBe("Sweet potato bake");
    expect(us.dishSweet1).toContain("pie");
    expect(us.dishSweet3).toContain("pie");
    expect(us.guestWhen).toContain("Nov 26");
    expect(us.guestWhen).toContain("apartment");
    expect(us.heroVeg).toContain("a vegetable");
    expect(us.balanceLead).toContain("nothing green");
    expect(us.venueLine).toContain("stovetop");
    expect(us.occasions.startsWith("A Thanksgiving")).toBe(true);
    expect(us.occasions).toContain("the office party");
    expect(us.courses.startsWith("Appetizers")).toBe(true);
    expect(us.unit).toBe("servings");
    expect(blob).not.toMatch(/\bpuddings?\b/);
    expect(blob).not.toMatch(/\bhob\b/);
    expect(blob).not.toMatch(/\bflat\b/);
    expect(blob).not.toMatch(/office do/);
    expect(blob).not.toMatch(/Sunday lunch/);
    expect(blob).not.toMatch(/\ba veg\b/);
  });
});
