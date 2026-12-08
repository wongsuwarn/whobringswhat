import { describe, expect, it } from "vitest";
import { normalizeInviteCode } from "@/lib/invite-code";

describe("normalizeInviteCode", () => {
  it("uppercases what someone typed in lower case", () => {
    expect(normalizeInviteCode("ab321")).toBe("AB321");
  });

  it("drops the spaces and hyphens people add when reading a code out", () => {
    expect(normalizeInviteCode("ab 321")).toBe("AB321");
    expect(normalizeInviteCode("AB-321")).toBe("AB321");
    expect(normalizeInviteCode("  ab - 3 2 1 ")).toBe("AB321");
  });

  it("leaves an already-clean code alone", () => {
    expect(normalizeInviteCode("AB321")).toBe("AB321");
  });

  it("treats nothing as an empty code rather than throwing", () => {
    expect(normalizeInviteCode("")).toBe("");
    expect(normalizeInviteCode(null)).toBe("");
    expect(normalizeInviteCode(undefined)).toBe("");
  });

  it("removes only whitespace and hyphens — anything else is the database's to reject", () => {
    expect(normalizeInviteCode("ab_321")).toBe("AB_321");
  });
});
