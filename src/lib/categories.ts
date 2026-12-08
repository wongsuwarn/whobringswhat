/**
 * Offered only when a trip has no categories of its own yet — enough to show
 * what kind of thing belongs in the field without dictating a taxonomy.
 * Taken from the shape of a real camping list rather than invented.
 */
export const DEFAULT_CATEGORIES = [
  "Camping",
  "Clothing",
  "Kitchen",
  "Toiletries",
  "Kids",
] as const;

export function categorySuggestions(used: string[]): string[] {
  return used.length > 0 ? used : [...DEFAULT_CATEGORIES];
}
