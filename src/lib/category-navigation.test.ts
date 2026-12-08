import { describe, expect, it } from "vitest";
import { categorySectionId } from "./category-navigation";

describe("categorySectionId", () => {
  it("keeps simple category names readable", () => {
    expect(categorySectionId("Kitchen")).toBe("category-Kitchen");
  });

  it("produces valid, distinct ids for free-text category names", () => {
    expect(categorySectionId("Food & drink")).toBe(
      "category-Food_20__26__20_drink",
    );
    expect(categorySectionId("A B")).not.toBe(categorySectionId("A_20_B"));
    expect(categorySectionId("Café")).toBe("category-Caf_e9_");
  });
});
