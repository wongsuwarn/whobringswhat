import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";

/**
 * A one-redirect note from joinTripByCodeAction to the join page it sends
 * someone back to, kept in a short-lived private cookie rather than the URL.
 *
 * Two things travel this way:
 *
 *   - the name that was typed before a failed join, so the form comes back
 *     filled in. A name is personal: in the URL it would sit in browser
 *     history and request logs, and go along with any copied link;
 *   - the outcome the action already got from its own re-resolve when the
 *     code itself stopped working ("not_found") or the account is throttled.
 *     The page renders that instead of resolving the code again, so one
 *     submit costs at most one counted attempt and the screen shows what
 *     actually happened ("code not found", not a "throttled" that only the
 *     page's own second attempt caused).
 *
 * Every submit gets its OWN note: a random id, a cookie named after it, and
 * that id (only the id) in the redirect as `f=<id>`. So two tabs submitting
 * at once can't overwrite each other's note, and a page only ever reads the
 * note its own redirect points at. A plain visit (no `f`) never reads a note
 * at all, so an old outcome can't outlive the submit it belonged to.
 *
 * A note also only counts for the same code and the same signed-in account,
 * and lapses after JOIN_FLASH_MAX_AGE_SECONDS. A Server Component can't
 * delete a cookie, so the page leaves it to lapse; the action keeps at most
 * MAX_JOIN_FLASHES of them, dropping the oldest, so they can't pile up.
 */
export const JOIN_FLASH_COOKIE_PREFIX = "wbw_join_flash_";
export const JOIN_FLASH_MAX_AGE_SECONDS = 60;
/** The most notes kept at once (one per in-flight submit). */
export const MAX_JOIN_FLASHES = 4;

/** Longest typed name carried back to the form, in user-perceived characters. */
export const MAX_CARRIED_NAME = 80;
/** And in UTF-8 bytes, so one "character" built from hundreds of combining marks can't make the cookie huge. */
export const MAX_CARRIED_NAME_BYTES = 320;

export type JoinFlashOutcome = "not_found" | "throttled";

export type JoinFlash = {
  code: string;
  userId: string;
  outcome?: JoinFlashOutcome;
  name?: string;
};

/** What the cookie holds: the note, plus its own id and when it was written. */
export type StoredJoinFlash = JoinFlash & { id: string; at: number };

const encoder = new TextEncoder();
const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/** A fresh per-submit id: 128 random bits, base64url (cookie- and URL-safe). */
export function newJoinFlashId(): string {
  return randomBytes(16).toString("base64url");
}

export function isJoinFlashId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}

export function joinFlashCookieName(id: string): string {
  return `${JOIN_FLASH_COOKIE_PREFIX}${id}`;
}

/**
 * The typed name, trimmed and cut to at most MAX_CARRIED_NAME characters and
 * MAX_CARRIED_NAME_BYTES bytes. It cuts between grapheme clusters, never
 * inside one, so an emoji (even a multi-part one like a family or a flag) is
 * either kept whole or left out, and the result is always well-formed text.
 */
export function carriedName(raw: string): string {
  const name = raw.trim();
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  let out = "";
  let count = 0;
  let bytes = 0;
  for (const { segment } of segmenter.segment(name)) {
    const size = encoder.encode(segment).length;
    if (count + 1 > MAX_CARRIED_NAME || bytes + size > MAX_CARRIED_NAME_BYTES) {
      break;
    }
    out += segment;
    count += 1;
    bytes += size;
  }
  return out;
}

export function encodeJoinFlash(flash: StoredJoinFlash): string {
  return Buffer.from(JSON.stringify(flash), "utf8").toString("base64url");
}

function parseStored(value: string | undefined): Record<string, unknown> | null {
  if (!value || value.length > 4096) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * The note, if the cookie holds a well-formed one for this submit id, this
 * code and this account; null otherwise.
 */
export function decodeJoinFlash(
  value: string | undefined,
  expected: { id: string; code: string; userId: string },
): JoinFlash | null {
  const f = parseStored(value);
  if (!f) return null;
  if (f.id !== expected.id || f.code !== expected.code || f.userId !== expected.userId) {
    return null;
  }
  const outcome =
    f.outcome === "not_found" || f.outcome === "throttled"
      ? f.outcome
      : undefined;
  const name = typeof f.name === "string" ? carriedName(f.name) : "";
  return {
    code: expected.code,
    userId: expected.userId,
    ...(outcome ? { outcome } : {}),
    ...(name ? { name } : {}),
  };
}

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/join",
  maxAge,
});

/**
 * From the action: leave a note for the page it is about to redirect to, and
 * return its id for the redirect's `f=`. Keeps at most MAX_JOIN_FLASHES notes,
 * dropping the oldest (and any that don't parse) first.
 */
export async function writeJoinFlash(flash: JoinFlash): Promise<string> {
  const jar = await cookies();
  const existing = jar
    .getAll()
    .filter((c) => c.name.startsWith(JOIN_FLASH_COOKIE_PREFIX) && c.value !== "")
    .map((c) => {
      const at = parseStored(c.value)?.at;
      return { name: c.name, at: typeof at === "number" ? at : -Infinity };
    })
    .sort((a, b) => b.at - a.at);
  for (const old of existing.slice(MAX_JOIN_FLASHES - 1)) {
    jar.set(old.name, "", cookieOptions(0));
  }

  const id = newJoinFlashId();
  jar.set(
    joinFlashCookieName(id),
    encodeJoinFlash({ ...flash, id, at: Date.now() }),
    cookieOptions(JOIN_FLASH_MAX_AGE_SECONDS),
  );
  return id;
}

/** From the page: the note its redirect points at, for this code and account, if it's still there. */
export async function readJoinFlash(
  id: string,
  expected: { code: string; userId: string },
): Promise<JoinFlash | null> {
  if (!isJoinFlashId(id)) return null;
  const jar = await cookies();
  return decodeJoinFlash(jar.get(joinFlashCookieName(id))?.value, { id, ...expected });
}
