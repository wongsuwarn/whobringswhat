import { describe, expect, it } from "vitest";
import {
  ACCOUNT_NAVIGATION_DESTINATIONS,
  APP_HEADER_DESTINATIONS,
  MY_GEAR_DESTINATION,
  tripNavMoreSections,
  tripNavPromotions,
  type AppNavigationDestination,
} from "@/lib/navigation";

function visibleAt(
  destinations: readonly AppNavigationDestination[],
  viewport: "desktop" | "mobile",
) {
  return destinations.filter(
    (destination) =>
      destination.visibility === "all" || destination.visibility === viewport,
  );
}

const emptyGroupTrip = {
  hasMeals: false,
  hasOpenAsks: false,
  asksBadge: 0,
  isGroupTrip: true,
};

describe("tripNavPromotions", () => {
  it("keeps empty food and asks destinations in More", () => {
    expect(tripNavPromotions(emptyGroupTrip)).toEqual({
      meals: false,
      asks: false,
    });
  });

  it("promotes food once a plan exists", () => {
    expect(
      tripNavPromotions({ ...emptyGroupTrip, hasMeals: true }).meals,
    ).toBe(true);
  });

  it("promotes asks for either an open ask or an unread/actionable badge", () => {
    expect(
      tripNavPromotions({ ...emptyGroupTrip, hasOpenAsks: true }).asks,
    ).toBe(true);
    expect(
      tripNavPromotions({ ...emptyGroupTrip, asksBadge: 1 }).asks,
    ).toBe(true);
  });

  it("never promotes group asks on a solo trip", () => {
    expect(
      tripNavPromotions({
        ...emptyGroupTrip,
        hasOpenAsks: true,
        asksBadge: 1,
        isGroupTrip: false,
      }).asks,
    ).toBe(false);
  });

  it("hides meals on a dinner, including the More disclosure", () => {
    expect(
      tripNavPromotions({ ...emptyGroupTrip, hasMeals: true, hideMeals: true }).meals,
    ).toBe(false);
    expect(
      tripNavMoreSections({ ...emptyGroupTrip, hideMeals: true }),
    ).toEqual(["asks"]);
  });

  it("keeps the trip More disclosure limited to trip sections", () => {
    expect(tripNavMoreSections(emptyGroupTrip)).toEqual(["meals", "asks"]);
    expect(
      tripNavMoreSections({
        ...emptyGroupTrip,
        hasMeals: true,
        hasOpenAsks: true,
      }),
    ).toEqual([]);
  });
});

describe("account-owned navigation", () => {
  it("removes gear from persistent desktop and mobile app navigation", () => {
    expect(visibleAt(APP_HEADER_DESTINATIONS, "desktop")).toMatchObject([
      { href: "/how-it-works", label: "How it works" },
      { href: "/account", label: "Account" },
    ]);
    expect(visibleAt(APP_HEADER_DESTINATIONS, "mobile")).toMatchObject([
      { href: "/account", label: "Account" },
    ]);
    expect(
      (APP_HEADER_DESTINATIONS as readonly AppNavigationDestination[]).some(
        ({ href }) => href === "/gear",
      ),
    ).toBe(false);
    expect(
      APP_HEADER_DESTINATIONS.find(({ href }) => href === "/account")
        ?.activePrefixes,
    ).toContain("/gear");
  });

  it("puts the My gear destination under Account at both widths", () => {
    expect(visibleAt(ACCOUNT_NAVIGATION_DESTINATIONS, "desktop")).toMatchObject([
      { href: "/gear", label: "My gear" },
    ]);
    expect(visibleAt(ACCOUNT_NAVIGATION_DESTINATIONS, "mobile")).toMatchObject([
      { href: "/how-it-works", label: "How it works" },
      { href: "/gear", label: "My gear" },
    ]);
    expect(MY_GEAR_DESTINATION.label).toBe("My gear");
  });
});
