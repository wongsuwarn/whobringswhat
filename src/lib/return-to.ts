/**
 * An app-relative path from a form's `return_to`. Anything else is null
 * and the caller uses its own page. Rejects a protocol-relative URL, a
 * backslash (including the percent-encoded form), and any ASCII control
 * character, so a redirect cannot leave the site or smuggle a header break.
 * Controls are checked on the raw value: trim would otherwise strip a
 * leading or trailing tab, newline, or carriage return.
 */
export function safeReturnTo(value: string): string | null {
  if (/[\u0000-\u001F\u007F]/.test(value)) return null;
  const path = value.trim();
  const safe =
    path.startsWith("/") &&
    !path.startsWith("//") &&
    !path.includes("\\") &&
    !/%5c/i.test(path);
  return safe ? path : null;
}
