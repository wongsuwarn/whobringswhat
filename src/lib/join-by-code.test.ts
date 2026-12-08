import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { INVALID_INVITE_CODE, joinByCodeWithRecovery } from "./join-by-code";

type Rpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: unknown }>;

/**
 * A stand-in for the two code RPCs, with 0127's rule: join_trip_via_code
 * joins only the trip this account last resolved, with the same code, while
 * that trip still has it. One remembered resolve per account, as in 0127.
 * `applied: false` is the database before 0127 (the join looks the code up
 * itself).
 */
function fakeDatabase({
  applied = true,
  throttled = false,
}: { applied?: boolean; throttled?: boolean } = {}) {
  const codes = new Map<string, string>([
    ["AB234", "trip-one"],
    ["CD567", "trip-two"],
  ]);
  const takenNames = new Set<string>();
  const members = new Set<string>();
  let remembered: { trip: string; code: string } | null = null;
  const calls: string[] = [];

  const refuse = (message: string) => ({
    data: null,
    error: Object.assign(new Error(message), { code: "P0001" }),
  });

  const rpc = vi.fn<Rpc>(async (name, args) => {
    calls.push(name);
    const code = String(args.p_code ?? "");
    if (name === "resolve_invite_code") {
      if (throttled) return { data: { status: "throttled" }, error: null };
      const trip = codes.get(code);
      if (!trip) return { data: { status: "not_found" }, error: null };
      remembered = { trip, code };
      return {
        data: {
          status: "found",
          trip_id: trip,
          name: trip,
          already_member: members.has(trip),
          preview: null,
        },
        error: null,
      };
    }
    if (name === "join_trip_via_code") {
      let trip: string | null;
      if (applied) {
        trip =
          remembered &&
          remembered.code === code &&
          codes.get(remembered.code) === remembered.trip
            ? remembered.trip
            : null;
      } else {
        trip = codes.get(code) ?? null;
      }
      if (!trip) return refuse(INVALID_INVITE_CODE);
      const displayName = args.p_display_name as string | null;
      if (displayName && takenNames.has(displayName)) {
        return refuse("that name is already taken");
      }
      members.add(trip);
      return {
        data: { id: `member-of-${trip}`, trip_id: trip, display_name: displayName },
        error: null,
      };
    }
    throw new Error(`unexpected rpc ${name}`);
  });

  return {
    supabase: { rpc } as unknown as SupabaseClient,
    calls,
    members,
    codes,
    takenNames,
    /** What the join page does on render. */
    renderJoinPage: (code: string) =>
      rpc("resolve_invite_code", { p_code: code }),
  };
}

const input = { displayName: "Sam" };

describe("joinByCodeWithRecovery", () => {
  it("joins straight away in the normal flow: one join, no extra resolve", async () => {
    const db = fakeDatabase();
    await db.renderJoinPage("AB234");
    db.calls.length = 0;

    const result = await joinByCodeWithRecovery(db.supabase, "AB234", input);

    expect(result).toMatchObject({ status: "joined", member: { trip_id: "trip-one" } });
    expect(db.calls).toEqual(["join_trip_via_code"]);
  });

  it("recovers a form that was already open when 0127 was applied (no stored resolve)", async () => {
    // Rendered before 0127: the old resolve stored nothing, so the database
    // now has no resolve for this account at all.
    const db = fakeDatabase();

    const result = await joinByCodeWithRecovery(db.supabase, "AB234", input);

    expect(result).toMatchObject({ status: "joined", member: { trip_id: "trip-one" } });
    expect(db.calls).toEqual([
      "join_trip_via_code",
      "resolve_invite_code",
      "join_trip_via_code",
    ]);
  });

  it("joins both trips when two invites are open at once", async () => {
    const db = fakeDatabase();
    await db.renderJoinPage("AB234"); // first tab
    await db.renderJoinPage("CD567"); // second tab replaces the first's resolve

    const first = await joinByCodeWithRecovery(db.supabase, "AB234", input);
    const second = await joinByCodeWithRecovery(db.supabase, "CD567", input);

    expect(first).toMatchObject({ status: "joined", member: { trip_id: "trip-one" } });
    expect(second).toMatchObject({ status: "joined", member: { trip_id: "trip-two" } });
    expect([...db.members].sort()).toEqual(["trip-one", "trip-two"]);
  });

  it("reports not_found when the code itself stopped working, without a second join", async () => {
    const db = fakeDatabase();
    await db.renderJoinPage("AB234");
    db.codes.delete("AB234"); // the host rotated or cleared it while the form was open
    db.calls.length = 0;

    const result = await joinByCodeWithRecovery(db.supabase, "AB234", input);

    expect(result).toEqual({ status: "not_found" });
    expect(db.calls).toEqual(["join_trip_via_code", "resolve_invite_code"]);
  });

  it("reports throttled when the re-resolve is throttled", async () => {
    const db = fakeDatabase({ throttled: true });

    const result = await joinByCodeWithRecovery(db.supabase, "AB234", input);

    expect(result).toEqual({ status: "throttled" });
    expect(db.calls).toEqual(["join_trip_via_code", "resolve_invite_code"]);
  });

  it("works unchanged on the database before 0127 (the join looks the code up itself)", async () => {
    const db = fakeDatabase({ applied: false });

    const result = await joinByCodeWithRecovery(db.supabase, "AB234", input);

    expect(result).toMatchObject({ status: "joined", member: { trip_id: "trip-one" } });
    expect(db.calls).toEqual(["join_trip_via_code"]);
  });

  it("rethrows any other join error without resolving again", async () => {
    const db = fakeDatabase();
    await db.renderJoinPage("AB234");
    db.takenNames.add("Sam");
    db.calls.length = 0;

    await expect(
      joinByCodeWithRecovery(db.supabase, "AB234", input),
    ).rejects.toThrow("that name is already taken");
    expect(db.calls).toEqual(["join_trip_via_code"]);
  });

  it("retries only once: a refusal on the retry is thrown, not retried again", async () => {
    const db = fakeDatabase();
    const rpc = db.supabase.rpc as unknown as ReturnType<typeof vi.fn<Rpc>>;
    const real = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (name, args) =>
      name === "join_trip_via_code"
        ? {
            data: null,
            error: Object.assign(new Error(INVALID_INVITE_CODE), { code: "P0001" }),
          }
        : real(name, args),
    );

    await expect(
      joinByCodeWithRecovery(db.supabase, "AB234", input),
    ).rejects.toThrow(INVALID_INVITE_CODE);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([
      "join_trip_via_code",
      "resolve_invite_code",
      "join_trip_via_code",
    ]);
  });
});
