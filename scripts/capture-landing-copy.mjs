#!/usr/bin/env node
/**
 * Targeted capture for reviewing the landing's copy beside the product image
 * it describes — `scripts/capture-screens.mjs` shoots whole pages, which is
 * the wrong grain for reading one block against one specimen.
 *
 *   node scripts/capture-landing-copy.mjs --label before --out docs/pr-assets/<slug>
 *
 * Three things it exists to get right, each measured rather than assumed:
 *
 * - `LandingProductProof`'s pinned stage only elects at >=1100x840 and
 *   motion-safe. A 1280x720 "desktop" photographs the static fallback while
 *   looking like it checked the live stage, so the desktop viewport here is
 *   1440x900 and every beat shot prints whether the enhancement was on.
 * - `FrontDoorReveal` is `position: fixed` and a programmatic scroll never
 *   dismisses it, so its session key is pre-set exactly as
 *   `capture-screens.mjs` does.
 * - Row motion is scroll-driven (`fills-in`, `animation-range: entry 10%
 *   cover 26%`), so a stitched screenshot of a section taller than the
 *   viewport renders its lower rows in the taken-away state — blank second
 *   lines, no chips. That is what the BLOCKS pass is for: one block centred
 *   in a real viewport, which is where a reader actually sees it resolved.
 */
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : fallback;
};

const BASE = arg("base-url", "http://127.0.0.1:3117");
const OUT = arg("out", "docs/pr-assets/wpt-landing-copy-simplify-fidelity");
const LABEL = arg("label", "before");

const VIEWPORTS = [
  { tag: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  {
    tag: "mobile",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
];

/** Sections keyed by a stable text anchor on the page. */
const SECTIONS = [
  ["hero", 'main > div:first-child'],
  ["band-01", "section.kit-band"],
  ["proof-header", "#landing-product-proof > div:first-child"],
  ["entry-03", 'section:has(h2:text-is("Three steps to a list everyone can use."))'],
  ["entry-04", 'section:has(h2:has-text("Everyone can see who’s bringing what."))'],
  ["entry-05", 'section:has(h2:text-is("Exactly as complicated as the trip is."))'],
  [
    "entry-06",
    'section:has(h2:text-is("Half of it can’t be packed until you’re walking out of the door."))',
  ],
  [
    "entry-07",
    'section:has(h2:text-is("Next year starts with what you learnt this year."))',
  ],
];

/** Single copy-plus-image blocks, each anchored on text that survives the
 *  pass so one run of this script can shoot both before and after. */
const BLOCKS = [
  ["focus-band-01", 'section.kit-band p:has-text("Nobody had to ask")'],
  ["focus-step-03", 'div:has(> p:text-is("See what’s covered — and what isn’t"))'],
  ["focus-asks", 'p:text-matches("^And (a spare is easier|there’s a board)")'],
  ["focus-grab", 'p:text-matches("they collect in")'],
  ["focus-do-it-again", 'div:has(> p:text-is("Do it again"))'],
];

async function run() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch();

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext(vp);
    // The front-door reveal is position:fixed and a programmatic scroll never
    // dismisses it, so it would photograph itself over every shot.
    await context.addInitScript(() => {
      try {
        sessionStorage.setItem("wpt:frontdoor-reveal:v1", "1");
      } catch {}
    });
    const page = await context.newPage();
    await page.goto(BASE, { waitUntil: "networkidle" });

    // Marketing motion is scroll-driven; walk to the bottom so below-fold
    // blocks are captured resolved rather than in their taken-away state.
    await page.evaluate(async () => {
      const step = window.innerHeight * 0.7;
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 90));
      }
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 700));
    });

    for (const [name, selector] of SECTIONS) {
      const el = page.locator(selector).first();
      await el.scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await el.screenshot({
        path: path.join(OUT, `${LABEL}-${name}-${vp.tag}.png`),
      });
      console.log(`${LABEL}-${name}-${vp.tag}`);
    }

    // The three proof beats. On the pinned desktop stage the static demo is
    // hidden and the picture is the fixed stage, so those are viewport shots
    // taken with each beat active; on mobile each article carries its own
    // static proof and an element shot is the whole scene.
    const beats = page.locator("[data-proof-beat]");
    for (let i = 0; i < 3; i += 1) {
      const beat = beats.nth(i);
      await beat.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy(0, 120));
      await page.waitForTimeout(1100);
      const active = await page.evaluate(
        () =>
          document.getElementById("landing-product-proof")?.dataset.proofActive,
      );
      const enhanced = await page.evaluate(() =>
        document.documentElement.classList.contains("wpt-proof-enhanced"),
      );
      const file = path.join(OUT, `${LABEL}-proof-beat-0${i + 1}-${vp.tag}.png`);
      if (enhanced) {
        await page.screenshot({ path: file });
      } else {
        await beat.screenshot({ path: file });
      }
      console.log(
        `${LABEL}-proof-beat-0${i + 1}-${vp.tag} (enhanced=${enhanced} active=${active})`,
      );
    }

    for (const [name, selector] of BLOCKS) {
      const el = page.locator(selector).first();
      // Document-relative, not viewport-relative: `boundingBox()` is measured
      // against the current scroll, so reusing it after an earlier block's
      // scroll silently targets a different part of the page.
      const top = await el.evaluate(
        (node) => node.getBoundingClientRect().top + window.scrollY,
      );
      await page.evaluate(
        ([y, h]) => window.scrollTo(0, y - h * 0.18),
        [top, vp.viewport.height],
      );
      await page.waitForTimeout(700);
      await page.screenshot({
        path: path.join(OUT, `${LABEL}-${name}-${vp.tag}.png`),
      });
      console.log(`${LABEL}-${name}-${vp.tag}`);
    }

    await context.close();
  }

  await browser.close();
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
