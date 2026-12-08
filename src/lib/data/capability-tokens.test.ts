import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  getTrip,
  previewTripByToken,
  previewTripDebrief,
  resolveMemberInviteToken,
} from "./trips";

const UNKNOWN = "550e8400-e29b-41d4-a716-446655440000";

/** Values that must never be sent to a uuid-typed RPC or column. */
const malformed = [
  ["a truncated uuid", "550e8400-e29b-41d4-a716-44665544000"],
  ["a random string", "not-a-uuid"],
  ["the wrong length", "1234"],
  ["special characters", "id!@#/.."],
  ["url-encoded junk", "foo%2F..%00%3Cscript%3E"],
  ["decoded junk", "<script>alert(1)</script>"],
  ["an empty token", ""],
  ["whitespace", "   "],
] as const;

const readers = [
  ["a join link", previewTripByToken, "preview_trip_by_token"],
  ["a member invite", resolveMemberInviteToken, "resolve_member_invite_token"],
  ["a debrief link", previewTripDebrief, "preview_trip_debrief"],
] as const;

function throwingRpc() {
  const rpc = vi.fn(async () => {
    throw Object.assign(new Error("invalid input syntax for type uuid"), {
      code: "22P02",
    });
  });
  return { supabase: { rpc } as unknown as SupabaseClient, rpc };
}

describe("capability tokens", () => {
  describe.each(readers)("%s", (_label, read, rpcName) => {
    it.each(malformed)(
      "treats %s as not found and does not throw",
      async (_name, token) => {
        const { supabase, rpc } = throwingRpc();
        await expect(read(supabase, token)).resolves.toBeNull();
        expect(rpc).not.toHaveBeenCalled();
      },
    );

    it("treats a well-formed unknown token as not found", async () => {
      const rpc = vi.fn(async () => ({ data: null, error: null }));
      const supabase = { rpc } as unknown as SupabaseClient;
      await expect(read(supabase, UNKNOWN)).resolves.toBeNull();
      expect(rpc).toHaveBeenCalledWith(rpcName, { p_token: UNKNOWN });
    });

    it("still throws when a well-formed token fails for another reason", async () => {
      const error = { message: "connection refused", code: "XX000" };
      const rpc = vi.fn(async () => ({ data: null, error }));
      const supabase = { rpc } as unknown as SupabaseClient;
      await expect(read(supabase, UNKNOWN)).rejects.toBe(error);
    });
  });

  it("returns the trip a real share token resolves to", async () => {
    const preview = {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Lake District camping",
      kind: "trip",
    };
    const rpc = vi.fn(async () => ({ data: preview, error: null }));
    const supabase = { rpc } as unknown as SupabaseClient;
    await expect(previewTripByToken(supabase, UNKNOWN)).resolves.toBe(preview);
  });

  it("returns the member a real invite token resolves to", async () => {
    const row = {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Lake District camping",
      type: null,
      kind: "trip",
      location: null,
      start_date: null,
      end_date: null,
      start_time: null,
      date_precision: "day",
      members: [],
      lists: [],
      preselect_member_id: "22222222-2222-4222-8222-222222222222",
      preselect_name: "Nadia",
      already_joined: false,
    };
    const rpc = vi.fn(async () => ({ data: row, error: null }));
    const supabase = { rpc } as unknown as SupabaseClient;
    await expect(resolveMemberInviteToken(supabase, UNKNOWN)).resolves.toMatchObject({
      preselectName: "Nadia",
      preselectMemberId: row.preselect_member_id,
      alreadyJoined: false,
      preview: { name: "Lake District camping" },
    });
  });

  it("accepts an uppercase uuid as a real token", async () => {
    const token = UNKNOWN.toUpperCase();
    const rpc = vi.fn(async () => ({ data: { name: "Found" }, error: null }));
    const supabase = { rpc } as unknown as SupabaseClient;
    await expect(previewTripDebrief(supabase, token)).resolves.toEqual({
      name: "Found",
    });
    expect(rpc).toHaveBeenCalledWith("preview_trip_debrief", { p_token: token });
  });
});

describe("trip ids", () => {
  it.each(malformed)(
    "treats %s as not found and does not query",
    async (_name, tripId) => {
      const from = vi.fn(() => {
        throw new Error("uuid cast should not be attempted");
      });
      const supabase = { from } as unknown as SupabaseClient;
      await expect(getTrip(supabase, tripId)).resolves.toBeNull();
      expect(from).not.toHaveBeenCalled();
    },
  );

  it("treats a well-formed unknown id as not found", async () => {
    const maybeSingle = vi.fn(async () => ({ data: null, error: null }));
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));
    const supabase = { from } as unknown as SupabaseClient;
    await expect(getTrip(supabase, UNKNOWN)).resolves.toBeNull();
    expect(from).toHaveBeenCalledWith("trips");
    expect(eq).toHaveBeenCalledWith("id", UNKNOWN);
  });
});
