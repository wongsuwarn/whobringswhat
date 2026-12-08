import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Bringing,
  CoveredBy,
  KitRow,
  MoreNeeded,
  PackLast,
  SpareOnOffer,
} from "@/components/landing-mocks";

describe("KitRow marketing parity", () => {
  it("puts the dominant claimant on line 1 and coverage facts on a right-aligned line 2", () => {
    const html = renderToStaticMarkup(
      createElement(KitRow, {
        state: "claimed",
        title: "Sleeping bags",
        quantity: 3,
        dominant: createElement(Bringing, {
          name: "Sophie",
          colour: "#2e6b5e",
          qty: 2,
          pinRight: true,
        }),
        meter: { committed: 2, needed: 3 },
        line2: createElement(MoreNeeded, { n: 1 }),
        badges: createElement(PackLast),
      }),
    );

    const primaryAt = html.indexOf("data-kit-row-primary");
    const dominantAt = html.indexOf("data-kit-row-dominant");
    const secondaryAt = html.indexOf("data-kit-row-secondary");

    expect(primaryAt).toBeGreaterThan(-1);
    expect(dominantAt).toBeGreaterThan(primaryAt);
    expect(secondaryAt).toBeGreaterThan(dominantAt);
    expect(html).toContain("flex-row-reverse");
    expect(html).toContain("justify-end");
    expect(html).toContain("2 of 3 covered");
    expect(html).toContain("1 more needed");
    expect(html).toContain(">Claimed<");
  });

  it("keeps settled claimants on line 1 but offers on line 2", () => {
    const settled = renderToStaticMarkup(
      createElement(KitRow, {
        state: "covered",
        title: "Tent",
        dominant: createElement(CoveredBy, {
          name: "Nadia",
          colour: "#a04d5e",
        }),
      }),
    );
    const offered = renderToStaticMarkup(
      createElement(KitRow, {
        state: "gap",
        title: "Portable charger",
        line2: createElement(SpareOnOffer, {
          name: "Callum",
          colour: "#5a6455",
        }),
      }),
    );

    expect(settled).toContain("data-kit-row-dominant");
    expect(settled).not.toContain("data-kit-row-secondary");
    expect(settled).toContain("flex-row-reverse");
    expect(settled).toContain(">Sorted<");

    expect(offered).not.toContain("data-kit-row-dominant");
    expect(offered).toContain("data-kit-row-secondary");
    expect(offered).toContain("Callum has a spare — take them up?");
    expect(offered).toContain("Not yet packed — needs someone");
  });

  it("only strikes deliberately skipped items, not packed ones", () => {
    const packed = renderToStaticMarkup(
      createElement(KitRow, { state: "packed", title: "Cool-bag" }),
    );
    const skipped = renderToStaticMarkup(
      createElement(KitRow, { state: "not_needed", title: "Projector" }),
    );

    expect(packed).not.toContain("line-through");
    expect(packed).toContain(">Sorted<");
    expect(skipped).toContain("line-through");
    expect(skipped).toContain("Not this item");
  });
});
