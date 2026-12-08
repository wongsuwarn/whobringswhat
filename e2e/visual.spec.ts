/** SCRATCH — visual-regression POC only. Not shipped. */
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/dev/visual");
  // The self-hosted Hanken Grotesk face is `font-display: swap`, and since
  // the single-face move it sets body copy too — without this wait the shot
  // can land in the metric-matched fallback state for the whole row, not
  // just its headings. `document.fonts.ready` is family-agnostic, so it
  // needs no repointing when the face changes.
  await page.evaluate(() => document.fonts.ready);
});

test("item row state matrix (group)", async ({ page }) => {
  await expect(page.getByTestId("vh-item-rows")).toHaveScreenshot(
    "item-rows-group.png",
  );
});

test("item row state matrix (solo)", async ({ page }) => {
  await expect(page.getByTestId("vh-item-rows-solo")).toHaveScreenshot(
    "item-rows-solo.png",
  );
});

test("badge-only rows keep their badges on the primary line", async ({ page }) => {
  const rows = page.getByTestId("vh-item-rows");

  for (const [itemId, badgeTitle] of [
    ["i-15", "Needs charging"],
    ["i-16", "Still to buy"],
  ] as const) {
    const rowBody = rows.locator(`#item-row-${itemId} a`);
    const primaryLines = rowBody.locator(":scope > div");

    await expect(primaryLines).toHaveCount(1);
    await expect(
      primaryLines.first().locator("svg").filter({ hasText: badgeTitle }),
    ).toBeVisible();
  }
});

test("quick-add form", async ({ page }) => {
  await expect(page.getByTestId("vh-add-item")).toHaveScreenshot(
    "add-item.png",
  );
});

test("quick-add form at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByTestId("vh-add-item")).toHaveScreenshot(
    "add-item-390.png",
  );
});

test("item row state matrix at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByTestId("vh-item-rows")).toHaveScreenshot(
    "item-rows-group-390.png",
  );
});
