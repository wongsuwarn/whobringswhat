/**
 * One deterministic identity colour per person, stable across every screen —
 * the person palette from the design proposal. Keyed by trip_members.id so a
 * member keeps their colour whether or not they've linked an account.
 */

export const PERSON_COLORS = [
  "#4f7085", // slate
  "#7a4e8f", // plum
  "#4a5fa5", // slate blue
  "#a85b32", // rust
  "#557a46", // moss
  "#5b7284", // storm
  "#a8842c", // ochre
  "#b0566b", // rose
] as const;

/** Plain-words names for the palette, for swatch labels and screen readers. */
export const PERSON_COLOR_NAMES: Record<string, string> = {
  "#4f7085": "Slate",
  "#7a4e8f": "Plum",
  "#4a5fa5": "Slate blue",
  "#a85b32": "Rust",
  "#557a46": "Moss",
  "#5b7284": "Storm",
  "#a8842c": "Ochre",
  "#b0566b": "Rose",
};

export function personColor(memberId: string): string {
  let h = 0;
  for (let i = 0; i < memberId.length; i++) {
    h = (h * 31 + memberId.charCodeAt(i)) >>> 0;
  }
  return PERSON_COLORS[h % PERSON_COLORS.length];
}

export function initials(name: string): string {
  return name
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .split(/\s+/)
    .map((p) => p[0])
    .filter((c) => c && /[a-zA-Z]/.test(c))
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
