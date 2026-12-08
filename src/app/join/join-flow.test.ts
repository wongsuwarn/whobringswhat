import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { INVALID_INVITE_CODE } from "@/lib/join-by-code";
import {
  JOIN_FLASH_COOKIE_PREFIX,
  MAX_CARRIED_NAME,
  MAX_JOIN_FLASHES,
  carriedName,
  decodeJoinFlash,
  encodeJoinFlash,
  joinFlashCookieName,
  newJoinFlashId,
} from "@/lib/join-flash";

/**
 * The whole submit-to-screen path of joining by code: the form posts to
 * joinTripByCodeAction, which redirects back to the join page, which renders.
 * Next's redirect and cookies, the Supabase client and the landing lookup are
 * stand-ins; the action, the page, the recovery and the flash note are real.
 */

// ---- stand-ins ------------------------------------------------------------

type CookieOptions = { httpOnly?: boolean; sameSite?: string; secure?: boolean; path?: string; maxAge?: number };
const jar = new Map<string, { value: string; options: CookieOptions }>();

// One browser's cookie jar, shared by its tabs. maxAge 0 deletes, as a browser would.
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const c = jar.get(name);
      return c ? { name, value: c.value } : undefined;
    },
    getAll: () => [...jar].map(([name, c]) => ({ name, value: c.value })),
    set: (name: string, value: string, options: CookieOptions) => {
      if (options.maxAge === 0) jar.delete(name);
      else jar.set(name, { value, options });
    },
  }),
}));

const flashCookies = () => [...jar.keys()].filter((n) => n.startsWith(JOIN_FLASH_COOKIE_PREFIX));
const flashId = (url: string) => new URL(url, "https://x").searchParams.get("f");

class Redirect extends Error {
  digest: string;
  constructor(public url: string) {
    super("NEXT_REDIRECT");
    this.digest = `NEXT_REDIRECT;replace;${url};307;`;
  }
}
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));

const USER_ID = "user-1";
let db: ReturnType<typeof fakeDatabase>;
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => db.supabase,
}));
vi.mock("@/lib/join-landing", () => ({
  landingAfterJoin: async (_s: unknown, member: { trip_id: string }) => `/trips/${member.trip_id}`,
}));
vi.mock("@/lib/data/account", () => ({
  getMyProfile: async () => ({ preferred_name: "Profile Name" }),
}));

/**
 * The two code RPCs with 0127's rules, plus the attempt gate: a resolve of a
 * code that matches nothing counts one failure, and from ten failures on
 * every resolve is "throttled". One remembered resolve per account.
 */
function fakeDatabase({ failures = 0 }: { failures?: number } = {}) {
  const codes = new Map<string, string>([
    ["AB234", "trip-one"],
    ["CD567", "trip-two"],
  ]);
  const takenNames = new Set<string>();
  let remembered: { trip: string; code: string } | null = null;
  const state = { failures, resolves: 0, joins: 0 };
  const refuse = (message: string) => ({
    data: null,
    error: Object.assign(new Error(message), { code: "P0001" }),
  });
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    const code = String(args.p_code ?? "");
    if (name === "resolve_invite_code") {
      state.resolves += 1;
      if (state.failures >= 10) return { data: { status: "throttled" }, error: null };
      const trip = codes.get(code);
      if (!trip) {
        state.failures += 1;
        return { data: { status: "not_found" }, error: null };
      }
      remembered = { trip, code };
      return {
        data: {
          status: "found",
          trip_id: trip,
          name: trip,
          already_member: false,
          preview: { members: [] },
        },
        error: null,
      };
    }
    if (name === "join_trip_via_code") {
      state.joins += 1;
      const trip =
        remembered && remembered.code === code && codes.get(code) === remembered.trip
          ? remembered.trip
          : null;
      if (!trip) return refuse(INVALID_INVITE_CODE);
      const displayName = args.p_display_name as string | null;
      if (displayName && takenNames.has(displayName)) return refuse("that name is already taken");
      return { data: { id: `member-of-${trip}`, trip_id: trip, display_name: displayName }, error: null };
    }
    throw new Error(`unexpected rpc ${name}`);
  });
  const supabase = {
    rpc,
    auth: { getUser: async () => ({ data: { user: { id: USER_ID } } }) },
  };
  return { supabase, state, codes, takenNames };
}

// ---- helpers ----------------------------------------------------------------

async function submit(fields: Record<string, string>): Promise<string> {
  const { joinTripByCodeAction } = await import("./actions");
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  try {
    await joinTripByCodeAction(form);
  } catch (err) {
    if (err instanceof Redirect) return err.url;
    throw err;
  }
  throw new Error("the action did not redirect");
}

/** Render the page at a /join?... URL the way Next would after a redirect. */
async function render(url: string): Promise<ReactElement> {
  const { default: JoinByCodePage } = await import("./page");
  const params = Object.fromEntries(new URL(url, "https://x").searchParams);
  return (await JoinByCodePage({ searchParams: Promise.resolve(params) })) as ReactElement;
}

/** The shell's content as a flat list of elements. */
function content(page: ReactElement): ReactElement[] {
  const children = (page.props as { children: unknown }).children;
  return (Array.isArray(children) ? children : [children]) as ReactElement[];
}
function names(page: ReactElement): string[] {
  return content(page).map((el) => (typeof el.type === "function" ? el.type.name : String(el.type)));
}
function identityName(page: ReactElement): string | null {
  const el = content(page).find((e) => typeof e.type === "function" && e.type.name === "JoinIdentity");
  return (el?.props as { preferredName: string | null } | undefined)?.preferredName ?? null;
}

beforeEach(() => {
  jar.clear();
});

// ---- the submit-to-screen path ---------------------------------------------

describe("join by code, from submit to the screen it lands on", () => {
  it("a code rotated while the form was open costs ONE failed attempt and shows 'not found', even from nine failures", async () => {
    db = fakeDatabase({ failures: 9 });
    await render("/join?code=AB234"); // the form, after the page's own resolve
    expect(db.state).toMatchObject({ resolves: 1, failures: 9 });
    db.codes.delete("AB234"); // the organiser rotates the code

    const url = await submit({ code: "AB234", display_name: "Sam" });
    expect(url).toMatch(/^\/join\?code=AB234&f=[A-Za-z0-9_-]{22}$/);
    expect(db.state).toMatchObject({ joins: 1, resolves: 2, failures: 10 });

    const page = await render(url);
    expect(names(page)).toEqual(["NoSuchCode"]);
    // the page used the action's outcome: no third resolve, no second failure
    expect(db.state).toMatchObject({ resolves: 2, failures: 10 });
  });

  it("shows 'throttled' when the action's own re-resolve was throttled, without resolving again", async () => {
    db = fakeDatabase({ failures: 0 });
    await render("/join?code=AB234");
    await render("/join?code=CD567"); // another invite opened since: AB234's resolve no longer counts
    db.state.failures = 10; // and the account is throttled since, by guesses elsewhere

    const url = await submit({ code: "AB234", display_name: "Sam" });
    expect(url).toMatch(/^\/join\?code=AB234&f=/);
    const page = await render(url);
    expect(names(page)).toEqual(["Throttled"]);
    expect(db.state.resolves).toBe(3); // two page renders + the action's one re-resolve; none by the page after the redirect
  });

  it("a form already open when 0127 was applied joins on submit (one extra resolve, no failure)", async () => {
    db = fakeDatabase();
    const url = await submit({ code: "AB234", display_name: "Sam" });
    expect(url).toBe("/trips/trip-one");
    expect(db.state).toMatchObject({ joins: 2, resolves: 1, failures: 0 });
    expect(flashCookies()).toEqual([]); // nothing to carry, so no note
  });

  it("two invites open at once: both join", async () => {
    db = fakeDatabase();
    await render("/join?code=AB234");
    await render("/join?code=CD567"); // replaced the first page's remembered resolve
    expect(await submit({ code: "AB234", display_name: "Sam" })).toBe("/trips/trip-one");
    expect(await submit({ code: "CD567", display_name: "Sam" })).toBe("/trips/trip-two");
    expect(db.state.failures).toBe(0);
  });

  it("an error brings the typed name back to the form, through a private cookie, not the URL", async () => {
    db = fakeDatabase();
    db.takenNames.add("Sam Lee");
    await render("/join?code=AB234");

    const url = await submit({ code: "AB234", display_name: "Sam Lee" });
    expect(url).toMatch(/^\/join\?code=AB234&error=that%20name%20is%20already%20taken&f=[A-Za-z0-9_-]{22}$/);
    expect(url).not.toContain("Sam");

    const cookie = jar.get(joinFlashCookieName(flashId(url)!));
    expect(cookie?.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/join", maxAge: 60 });
    expect(cookie?.value).not.toContain("Sam");

    const page = await render(url);
    expect(names(page)).toEqual(["JoinCard", "JoinIdentity"]);
    expect(identityName(page)).toBe("Sam Lee");
  });

  it("keeps a multibyte name whole at the length limit, through the error and back", async () => {
    db = fakeDatabase();
    const family = "👨‍👩‍👧"; // one character, five code points, eight UTF-16 units
    const typed = "a".repeat(MAX_CARRIED_NAME - 1) + family + "😀";
    db.takenNames.add(typed);
    await render("/join?code=AB234");

    const url = await submit({ code: "AB234", display_name: typed });
    const page = await render(url);
    // 79 letters + the family emoji = 80 characters; the last emoji is left out, not cut in half
    expect(identityName(page)).toBe("a".repeat(MAX_CARRIED_NAME - 1) + family);
  });

  it("ignores a note left for another code or another account", async () => {
    db = fakeDatabase();
    const id = newJoinFlashId();
    jar.set(joinFlashCookieName(id), {
      value: encodeJoinFlash({ id, at: Date.now(), code: "CD567", userId: USER_ID, outcome: "not_found", name: "Other" }),
      options: { maxAge: 60 },
    });
    const page = await render(`/join?code=AB234&error=x&f=${id}`);
    expect(names(page)).toEqual(["JoinCard", "JoinIdentity"]);
    expect(identityName(page)).toBe("Profile Name");
    expect(db.state.resolves).toBe(1);
  });

  // ---- one note per submit (round 3 review) ---------------------------------

  it("two tabs submitting at once each see their own outcome, and the second can't cost the first an extra resolve", async () => {
    db = fakeDatabase({ failures: 8 });
    db.takenNames.add("Sam Lee");
    await render("/join?code=AB234"); // tab 1's form
    await render("/join?code=CD567"); // tab 2's form
    expect(db.state).toMatchObject({ resolves: 2, failures: 8 });
    db.codes.delete("AB234"); // tab 1's code is rotated

    // Both submit before either redirect renders.
    const url1 = await submit({ code: "AB234", display_name: "Sam" }); // re-resolve: not found, failure 9
    const url2 = await submit({ code: "CD567", display_name: "Sam Lee" }); // the name is taken
    expect(db.state).toMatchObject({ resolves: 3, failures: 9 });
    expect(flashId(url1)).not.toBe(flashId(url2));
    expect(flashCookies()).toHaveLength(2);

    const page2 = await render(url2);
    expect(names(page2)).toEqual(["JoinCard", "JoinIdentity"]);
    expect(identityName(page2)).toBe("Sam Lee");
    expect(db.state).toMatchObject({ resolves: 4, failures: 9 }); // the error page looks its (valid) code up

    const page1 = await render(url1);
    expect(names(page1)).toEqual(["NoSuchCode"]);
    // tab 1's page used its own note: no fifth resolve, and the account is still one short of the limit
    expect(db.state).toMatchObject({ resolves: 4, failures: 9 });
  });

  it("an old 'not found' isn't shown on a fresh visit once the code works again", async () => {
    db = fakeDatabase();
    await render("/join?code=AB234");
    db.codes.delete("AB234");
    const url = await submit({ code: "AB234", display_name: "Sam" });
    expect(names(await render(url))).toEqual(["NoSuchCode"]);

    db.codes.set("AB234", "trip-one"); // the organiser puts it back
    const fresh = await render("/join?code=AB234"); // the note is still in the jar, but this visit has no f
    expect(flashCookies()).toHaveLength(1);
    expect(names(fresh)).toEqual(["JoinCard", "JoinIdentity"]);
  });

  it("an outcome redirect whose note is gone doesn't resolve again: it offers a fresh look instead", async () => {
    db = fakeDatabase({ failures: 9 });
    await render("/join?code=AB234");
    db.codes.delete("AB234");
    const url = await submit({ code: "AB234", display_name: "Sam" });
    expect(db.state).toMatchObject({ resolves: 2, failures: 10 });

    jar.clear(); // the note lapsed (or the browser dropped it)
    const page = await render(url);
    expect(names(page)).toEqual(["CheckAgain"]);
    expect((content(page)[0].props as { nextPath: string }).nextPath).toBe("/join?code=AB234");
    expect(db.state).toMatchObject({ resolves: 2, failures: 10 });

    // Same for an f that was never ours, or that isn't an id at all.
    expect(names(await render(`/join?code=AB234&f=${newJoinFlashId()}`))).toEqual(["CheckAgain"]);
    expect(names(await render("/join?code=AB234&f=nonsense"))).toEqual(["CheckAgain"]);
    expect(db.state.resolves).toBe(2);
  });

  it(`keeps at most ${MAX_JOIN_FLASHES} notes, dropping the oldest`, async () => {
    db = fakeDatabase();
    db.takenNames.add("Sam");
    await render("/join?code=AB234");
    const urls: string[] = [];
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let i = 0; i < MAX_JOIN_FLASHES + 3; i++) {
      vi.setSystemTime(Date.UTC(2026, 10, 23, 12, 0, i));
      urls.push(await submit({ code: "AB234", display_name: "Sam" }));
    }
    vi.useRealTimers();
    const kept = urls.slice(-MAX_JOIN_FLASHES).map((u) => joinFlashCookieName(flashId(u)!));
    expect(flashCookies().sort()).toEqual(kept.sort());
  });
});

// ---- the name cut and the note's format -------------------------------------

describe("carriedName", () => {
  it("never splits a surrogate pair where slice(0, 80) would", () => {
    const typed = "a".repeat(79) + "😀";
    expect(typed.slice(0, 80)).not.toBe(typed); // the old cut left half an emoji
    expect(carriedName(typed)).toBe(typed);
    expect(() => encodeURIComponent(carriedName(typed))).not.toThrow();
  });

  it("cuts at 80 characters, between graphemes", () => {
    expect(carriedName("😀".repeat(100))).toBe("😀".repeat(80)); // 80 × 4 bytes: exactly at both limits
  });

  it("cuts at the byte limit first when characters are large, still between graphemes", () => {
    const flag = "🇳🇿"; // one character, two code points, 8 bytes
    expect(carriedName(flag.repeat(100))).toBe(flag.repeat(40));
  });

  it("caps the bytes too, so one character stacked with combining marks can't grow the cookie", () => {
    const heavy = "e" + "́".repeat(1000);
    expect(new TextEncoder().encode(carriedName(heavy + "x")).length).toBeLessThanOrEqual(320);
  });

  it("trims", () => {
    expect(carriedName("  Sam  ")).toBe("Sam");
  });
});

describe("decodeJoinFlash", () => {
  const id = newJoinFlashId();
  const expected = { id, code: "AB234", userId: USER_ID };
  const stored = { id, at: 1, code: "AB234", userId: USER_ID };

  it("round-trips", () => {
    const value = encodeJoinFlash({ ...stored, name: "Zoë 😀" });
    expect(decodeJoinFlash(value, expected)).toEqual({ code: "AB234", userId: USER_ID, name: "Zoë 😀" });
  });

  it("only matches its own submit id", () => {
    const value = encodeJoinFlash({ ...stored, outcome: "not_found" });
    expect(decodeJoinFlash(value, { ...expected, id: newJoinFlashId() })).toBeNull();
  });

  it("rejects garbage, wrong shapes and unknown outcomes", () => {
    expect(decodeJoinFlash("%%%", expected)).toBeNull();
    expect(decodeJoinFlash(undefined, expected)).toBeNull();
    expect(decodeJoinFlash(Buffer.from("[1]").toString("base64url"), expected)).toBeNull();
    const odd = encodeJoinFlash({ ...stored, outcome: "joined" as never });
    expect(decodeJoinFlash(odd, expected)).toEqual({ code: "AB234", userId: USER_ID });
  });
});
