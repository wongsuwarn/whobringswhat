/**
 * The short, human-sayable way into a trip — "AB321", two letters then three
 * digits (migration 0086). It exists alongside the long share link for the
 * moment sharing happens out loud: across a kitchen, over the phone, on a
 * whiteboard at the end of a meeting.
 *
 * Normalising is a client-side mirror of what every code RPC already does in
 * SQL (`upper(regexp_replace(code, '[\s-]', '', 'g'))`), kept character-for-
 * character identical so the code in the address bar, the code on screen and
 * the code the database looks up are always the same string. It is
 * deliberately forgiving: someone typing what they heard writes "ab 321" or
 * "AB-321" as readily as "AB321", and all three are the same code.
 *
 * Nothing here validates the shape. A wrong code is the database's answer to
 * give (and its rate limiter's to count), not something to guess at in the
 * browser — and a code minted before 0086 is a perfectly good code that this
 * shape wouldn't match.
 */
export function normalizeInviteCode(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[\s-]/g, "").toUpperCase();
}
