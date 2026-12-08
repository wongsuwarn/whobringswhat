/** Category affordances stay out of ordinary lists and appear at the size
 * called out by the product review that introduced them. */
export const LONG_LIST_CATEGORY_THRESHOLD = 80;

/**
 * A stable, valid HTML id for a free-text category name. ASCII letters and
 * numbers stay readable; every other code point is escaped so spaces,
 * punctuation, Unicode, and literal underscores cannot create collisions.
 */
export function categorySectionId(name: string): string {
  const encoded = Array.from(name.normalize("NFC"), (character) =>
    /^[A-Za-z0-9]$/.test(character)
      ? character
      : `_${character.codePointAt(0)?.toString(16)}_`,
  ).join("");

  return `category-${encoded || "Other"}`;
}
