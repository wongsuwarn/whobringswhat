/**
 * Marketing copy for the UK and the US. One request picks a variant and
 * then forgets the country:
 *
 * 1. `?region=uk|us` when the visitor said so
 * 2. else the `wpt_region` cookie that choice is remembered in
 * 3. else `x-vercel-ip-country` — GB and IE are uk; everything else,
 *    including a missing header, is us
 *
 * The cookie stores `uk` or `us` for seven days. It never stores a country
 * code. `/` and `/how-it-works` already read the auth cookie, so they render
 * dynamically and Next sends `Cache-Control: private, no-store`. A shared
 * cache keyed only on the country header would drop the visitor's own
 * choice, and varying on `Cookie` would not be shared. `?region=` is its
 * own URL.
 */

export type Region = "uk" | "us";

export const REGION_COOKIE = "wpt_region";

/** Seven days. A spelling choice, not a country. */
export const REGION_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export function regionFromCountry(country: string | null | undefined): Region {
  const code = country?.trim().toUpperCase();
  if (code === "GB" || code === "IE") return "uk";
  return "us";
}

/** Only an explicit uk/us choice counts. A country code is not one. */
export function regionFromChoice(value: string | null | undefined): Region | null {
  if (value === "uk" || value === "us") return value;
  return null;
}

export type RegionCopy = {
  heroPromised: string;
  heroVeg: string;
  menuTitle: string;
  menuMeta: string;
  courseDessert: string;
  dishMain: string;
  dishSide: string;
  dishVeg: string;
  dishSweet1: string;
  dishSweet3: string;
  guestWhen: string;
  balanceLead: string;
  balanceWarning: string;
  occasions: string;
  essentialsWhen: string;
  limitFlat: string;
  venueLine: string;
  courses: string;
  balanceHow: string;
  portionsMeta: string;
  unit: string;
};

export const REGION_COPY: Record<Region, RegionCopy> = {
  uk: {
    heroPromised: "Nadia’s doing the roast potatoes",
    heroVeg: "Three puddings — nobody’s doing a veg",
    menuTitle: "Sunday lunch at Tom’s",
    menuMeta: "Sunday · 1pm · 10 coming",
    courseDessert: "Puddings",
    dishMain: "Roast chicken",
    dishSide: "Roast potatoes",
    dishVeg: "A green veg",
    dishSweet1: "Apple crumble",
    dishSweet3: "Trifle",
    guestWhen: "Thu 26 Nov · 4pm · Maya’s flat",
    balanceLead:
      "Every dish says how many it serves. Mains, sides, puddings and drinks are counted against everyone who’s said they’re coming — so three puddings and no veg shows up on Tuesday, not at the table.",
    balanceWarning: "Plenty of pudding, nothing green yet.",
    occasions: "A Christmas lunch, a Sunday roast, the office do.",
    essentialsWhen: "Thu 26 Nov · 4pm · one oven",
    limitFlat: "Set a limit on numbers if the flat only fits fourteen.",
    venueLine: "One oven, four-ring hob, small fridge. Up to 14.",
    courses: "Starters, mains, sides, puddings, drinks and essentials.",
    balanceHow:
      "Portions are counted against everyone who’s confirmed. When it tips — too much pudding, nothing for the vegan, three things wanting one oven — it says so in one line.",
    portionsMeta: "5 of 12 portions",
    unit: "portions",
  },
  us: {
    heroPromised: "Nadia’s doing the sweet potato bake",
    heroVeg: "Three desserts — nobody’s doing a vegetable",
    menuTitle: "Thanksgiving at Tom’s",
    menuMeta: "Nov 26 · 4pm · 10 coming",
    courseDessert: "Desserts",
    dishMain: "Roast turkey",
    dishSide: "Sweet potato bake",
    dishVeg: "A vegetable",
    dishSweet1: "Pumpkin pie",
    dishSweet3: "Apple pie",
    guestWhen: "Thu Nov 26 · 4pm · Maya’s apartment",
    balanceLead:
      "Every dish says how many it serves. Mains, sides, desserts and drinks are counted against everyone who’s said they’re coming — so three desserts and nothing green shows up on Tuesday, not at the table.",
    balanceWarning: "Plenty of dessert, nothing green yet.",
    occasions: "A Thanksgiving, a Friendsgiving, the office party.",
    essentialsWhen: "Thu Nov 26 · 4pm · one oven",
    limitFlat: "Set a limit on numbers if the apartment only fits fourteen.",
    venueLine: "One oven, four-burner stovetop, small fridge. Up to 14.",
    courses: "Appetizers, mains, sides, desserts, drinks and essentials.",
    balanceHow:
      "Servings are counted against everyone who’s confirmed. When it tips — too much dessert, nothing for the vegan, three things wanting one oven — it says so in one line.",
    portionsMeta: "5 of 12 servings",
    unit: "servings",
  },
};
