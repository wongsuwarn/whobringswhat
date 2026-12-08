const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Canonical text form of a uuid. Share tokens, debrief tokens and trip ids
 * are stored as uuid, and Postgres raises 22P02 (invalid input syntax) for
 * anything else — a truncated link, a random string — before the query can
 * return "no row". Callers treat a false result as not found.
 */
export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
