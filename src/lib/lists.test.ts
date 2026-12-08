import { describe, expect, it } from "vitest";
import { canWriteList } from "@/lib/lists";
import { makeMember } from "@/lib/test-helpers";

describe("canWriteList", () => {
  it("denies everyone when there is no member", () => {
    expect(canWriteList({ subgroup_id: null, owner_member_id: null }, null)).toBe(
      false,
    );
  });

  it("allows any trip member to write a whole-group list", () => {
    const member = makeMember({ subgroup_id: "house-a" });
    expect(
      canWriteList({ subgroup_id: null, owner_member_id: null }, member),
    ).toBe(true);
  });

  it("allows a subgroup's own member to write its list", () => {
    const member = makeMember({ subgroup_id: "house-a" });
    expect(
      canWriteList({ subgroup_id: "house-a", owner_member_id: null }, member),
    ).toBe(true);
  });

  it("denies a member of a different subgroup", () => {
    const member = makeMember({ subgroup_id: "house-b" });
    expect(
      canWriteList({ subgroup_id: "house-a", owner_member_id: null }, member),
    ).toBe(false);
  });

  it("allows only the owner to write a personal list", () => {
    const owner = makeMember({ id: "me" });
    const other = makeMember({ id: "someone-else" });
    const list = { subgroup_id: null, owner_member_id: "me" };
    expect(canWriteList(list, owner)).toBe(true);
    expect(canWriteList(list, other)).toBe(false);
  });

  it("checks the personal branch first, so the organiser allowance never reaches it", () => {
    const tripOwner = makeMember({ id: "captain", role: "owner", subgroup_id: null });
    const list = { subgroup_id: null, owner_member_id: "someone-else" };
    const allMembers = [{ subgroup_id: null, user_id: null }];
    expect(canWriteList(list, tripOwner, allMembers)).toBe(false);
  });

  it("lets the trip owner write an unjoined household's list", () => {
    const tripOwner = makeMember({ role: "owner", subgroup_id: null });
    const list = { subgroup_id: "house-a", owner_member_id: null };
    const allMembers = [{ subgroup_id: "house-a", user_id: null }];
    expect(canWriteList(list, tripOwner, allMembers)).toBe(true);
  });

  it("revokes the trip owner's allowance once anyone in the household joins", () => {
    const tripOwner = makeMember({ role: "owner", subgroup_id: null });
    const list = { subgroup_id: "house-a", owner_member_id: null };
    const allMembers = [{ subgroup_id: "house-a", user_id: "user-123" }];
    expect(canWriteList(list, tripOwner, allMembers)).toBe(false);
  });

  it("falls back to the strict household rule when allMembers is omitted", () => {
    const tripOwner = makeMember({ role: "owner", subgroup_id: null });
    const list = { subgroup_id: "house-a", owner_member_id: null };
    expect(canWriteList(list, tripOwner)).toBe(false);
  });

  it("does not extend the organiser allowance to a non-owner member", () => {
    const member = makeMember({ role: "member", subgroup_id: null });
    const list = { subgroup_id: "house-a", owner_member_id: null };
    const allMembers = [{ subgroup_id: "house-a", user_id: null }];
    expect(canWriteList(list, member, allMembers)).toBe(false);
  });
});
