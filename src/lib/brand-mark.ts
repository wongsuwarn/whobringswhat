/**
 * The mark — "Every course covered": one plate cut into four wedges, a
 * fraction apart, each a different weight of the same colour. Mains, sides,
 * puddings, drinks; four people's contributions that add up to one meal.
 * Drawn as four quarter-discs on a 64-unit grid so it stays a crisp circle
 * of four parts at 16px.
 *
 * Every surface that draws the mark reads it from here — Logo.tsx,
 * apple-icon.tsx and the four opengraph-image routes. public/icon.svg and
 * src/app/favicon.ico are static copies of the same geometry; change one,
 * change all.
 */
export const MARK_VIEWBOX = "0 0 64 64";

export const MARK_WEDGES: readonly { d: string; opacity: number }[] = [
  { d: "M30 30H4A26 26 0 0 1 30 4Z", opacity: 1 },
  { d: "M34 30V4A26 26 0 0 1 60 30Z", opacity: 0.74 },
  { d: "M34 34H60A26 26 0 0 1 34 60Z", opacity: 0.54 },
  { d: "M30 34V60A26 26 0 0 1 4 34Z", opacity: 0.86 },
];

/** Damson, the identity colour, and the linen it's knocked out of. */
export const BRAND_DAMSON = "#6e2f50";
export const BRAND_DAMSON_DEEP = "#552340";
export const BRAND_LINEN = "#f6f0e6";

export const PRODUCT_NAME = "Who Brings What";
