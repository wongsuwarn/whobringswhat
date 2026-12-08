import { describe, expect, it } from "vitest";
import { safeReturnTo } from "@/lib/return-to";

describe("safeReturnTo", () => {
  it("keeps an app path", () => {
    expect(safeReturnTo("/ok")).toBe("/ok");
  });

  it("rejects a protocol-relative URL", () => {
    expect(safeReturnTo("//evil.com")).toBeNull();
  });

  it("rejects a backslash", () => {
    expect(safeReturnTo("/\\evil.com")).toBeNull();
  });

  it("rejects ASCII control characters anywhere in the value", () => {
    expect(safeReturnTo("/ok\u0000")).toBeNull();
    expect(safeReturnTo("/ok\u0001mid")).toBeNull();
    expect(safeReturnTo("/ok\u001F")).toBeNull();
    expect(safeReturnTo("/ok\u007F")).toBeNull();
    expect(safeReturnTo("/ok\tok")).toBeNull();
    expect(safeReturnTo("/ok\nok")).toBeNull();
    expect(safeReturnTo("/ok\rok")).toBeNull();
    expect(safeReturnTo("\t/ok")).toBeNull();
    expect(safeReturnTo("/ok\n")).toBeNull();
    expect(safeReturnTo("\r/ok")).toBeNull();
  });

  it("rejects a percent-encoded backslash", () => {
    expect(safeReturnTo("/%5cevil.com")).toBeNull();
    expect(safeReturnTo("/%5Cevil.com")).toBeNull();
  });

  it("rejects an absolute URL", () => {
    expect(safeReturnTo("https://evil.com")).toBeNull();
  });
});
