import { describe, expect, it } from "vitest";
import { initials } from "@/lib/avatar";

describe("initials", () => {
  it("returns two letters for a plain two-word name", () => {
    expect(initials("Sophie Callum")).toBe("SC");
  });

  it("returns one letter for a single-word name", () => {
    expect(initials("Milo")).toBe("M");
  });

  it("strips trailing parenthetical and returns single letter (main bug case)", () => {
    expect(initials("Woody (Sam's dad)")).toBe("W");
  });

  it("strips parenthetical and uses remaining words for initials", () => {
    expect(initials("John (Dr.) Smith")).toBe("JS");
  });

  it("handles multiple parentheticals", () => {
    expect(initials("John (the tall one) (from London)")).toBe("J");
  });

  it("filters out words starting with non-letter punctuation", () => {
    expect(initials("Quick -Brown Fox")).toBe("QF");
  });

  it("handles names with extra whitespace", () => {
    expect(initials("  Oliver  Freya  ")).toBe("OF");
  });

  it("uppercases lowercase input", () => {
    expect(initials("sophie callum")).toBe("SC");
  });

  it("limits to two initials even with many words", () => {
    expect(initials("Alice Bob Charlie David")).toBe("AB");
  });

  it("returns empty string for empty input", () => {
    expect(initials("")).toBe("");
  });

  it("returns empty string for whitespace-only input", () => {
    expect(initials("   ")).toBe("");
  });

  it("returns empty string for input with only punctuation", () => {
    expect(initials("((())) ---")).toBe("");
  });
});
