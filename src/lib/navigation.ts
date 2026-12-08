export type NavigationVisibility = "all" | "desktop" | "mobile";

export interface AppNavigationDestination {
  href: string;
  label: string;
  description?: string;
  visibility: NavigationVisibility;
  activePrefixes: readonly string[];
}

/** Reusable gear belongs to the signed-in account, not the global app shell. */
export const MY_GEAR_DESTINATION = {
  href: "/gear",
  label: "My gear",
  description: "Reusable kit saved to your account",
  visibility: "all",
  activePrefixes: ["/gear"],
} as const satisfies AppNavigationDestination;

/** Persistent global chrome: gear is deliberately reached through Account. */
export const APP_HEADER_DESTINATIONS = [
  {
    href: "/how-it-works",
    label: "How it works",
    visibility: "desktop",
    activePrefixes: ["/how-it-works"],
  },
  {
    href: "/account",
    label: "Account",
    visibility: "all",
    activePrefixes: ["/account", "/gear"],
  },
] as const satisfies readonly AppNavigationDestination[];

/**
 * Account-owned destinations. How it works is repeated here only on mobile,
 * where the persistent header hides it; My gear lives here at every width.
 */
export const ACCOUNT_NAVIGATION_DESTINATIONS = [
  {
    href: "/how-it-works",
    label: "How it works",
    description: "A quick tour of planning together",
    visibility: "mobile",
    activePrefixes: ["/how-it-works"],
  },
  MY_GEAR_DESTINATION,
] as const satisfies readonly AppNavigationDestination[];

export interface TripNavPromotionInput {
  hasMeals: boolean;
  hasOpenAsks: boolean;
  asksBadge: number;
  isGroupTrip: boolean;
  /** Dinners have no meals tab, link, or More entry. Camping and events omit this. */
  hideMeals?: boolean;
}

/**
 * Secondary trip features earn a primary tab from real use, not merely from
 * the route existing. The route remains reachable through More either way.
 */
export function tripNavPromotions({
  hasMeals,
  hasOpenAsks,
  asksBadge,
  isGroupTrip,
  hideMeals,
}: TripNavPromotionInput) {
  return {
    meals: !hideMeals && hasMeals,
    asks: isGroupTrip && (hasOpenAsks || asksBadge > 0),
  };
}

/** Only trip-scoped sections can appear in a trip's More disclosure. */
export function tripNavMoreSections(input: TripNavPromotionInput) {
  const promotions = tripNavPromotions(input);
  return [
    ...(!input.hideMeals && !promotions.meals ? (["meals"] as const) : []),
    ...(input.isGroupTrip && !promotions.asks ? (["asks"] as const) : []),
  ];
}
