import { describe, expect, it } from "vitest";
describe("wbw-06 guardrail", () => {
  it("fails on purpose to prove a red check blocks merging", () => {
    expect(true).toBe(false);
  });
});
