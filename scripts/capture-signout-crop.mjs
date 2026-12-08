#!/usr/bin/env node
/**
 * Task-scoped crop capture for the account page's "Sign out" button.
 *
 * The standard `capture-screens.mjs` set is a full-page 1440x900 shot, which
 * is the right baseline but cannot show what this change is about: a hover
 * colour on a ~90px control. This writes tight crops spanning Sign out *and*
 * the delete-account control below it, so the two can be judged against each
 * other in one image, in both resting and hovered states.
 *
 *   node --env-file-if-exists=.env.local \
 *        --env-file-if-exists=~/.config/wpt/capture.env \
 *        scripts/capture-signout-crop.mjs --label after --out .pr-assets/<slug>
 *
 * `--variant` additionally re-shoots the hover state with the cautionary
 * (warm amber) treatment injected at runtime — a comparison render only,
 * never a shipped treatment, so it is applied as a stylesheet rule rather
 * than by editing the component.
 */
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : fallback;
};

const BASE = arg("base-url", "http://127.0.0.1:3210");
const OUT = arg("out", ".pr-assets/capture");
const LABEL = arg("label", "after");
const WITH_VARIANT = argv.includes("--variant");

const email = process.env.WPT_QA_EMAIL;
const password = process.env.WPT_QA_PASSWORD;
if (!email || !password) throw new Error("WPT_QA_EMAIL / WPT_QA_PASSWORD required");

await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});
const page = await ctx.newPage();

await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', email);
await page.fill('input[name="password"]', password);
await Promise.all([
  page.waitForURL((u) => u.pathname === "/"),
  page.locator('input[name="password"]').press("Enter"),
]);

await page.goto(`${BASE}/account`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);

// Never let an evidence image become a credential copy.
const emailNode = page.getByText(email, { exact: true });
if (await emailNode.count()) {
  await emailNode.evaluate((n) => {
    n.textContent = "QA account email (redacted)";
  });
}

// A `transition-colors` tween would otherwise be caught mid-flight; the
// finished colour is the thing under review.
await page.addStyleTag({ content: "* { transition: none !important }" });

const signOut = page.getByRole("button", { name: "Sign out" });
// A clip is viewport-relative and silently clamps at the viewport edge, so
// the whole region has to be on screen before any rect is measured.
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(150);

/** Clip spanning Sign out through the whole delete-account section. */
async function clipRect() {
  return page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Sign out",
    );
    const section = [...document.querySelectorAll("section")].find((s) =>
      s.textContent?.includes("Delete your account"),
    );
    const a = btn.getBoundingClientRect();
    const b = (section ?? btn).getBoundingClientRect();
    const pad = 18;
    return {
      x: Math.max(0, a.left - pad),
      y: Math.max(0, a.top - pad),
      width: Math.min(720, Math.max(a.width, b.width) + pad * 2),
      height: b.bottom - a.top + pad * 2,
    };
  });
}

async function shoot(name) {
  const file = path.join(OUT, `${name}.png`);
  const clip = await clipRect();
  const vp = page.viewportSize();
  if (clip.y + clip.height > vp.height || clip.x + clip.width > vp.width) {
    throw new Error(`${name}: clip ${JSON.stringify(clip)} falls outside the viewport`);
  }
  await page.screenshot({ path: file, clip });
  console.log(`${file}  clip=${clip.width}x${clip.height}`);
}

await shoot(`crop-${LABEL}-signout-rest`);
await signOut.hover();
await page.waitForTimeout(120);
await shoot(`crop-${LABEL}-signout-hover`);

if (WITH_VARIANT) {
  // Cautionary comparison render: warm and restrained (amber-line border,
  // amber-deep text), deliberately a different family from delete-account's
  // --color-danger. Injected, not shipped.
  // Tag the one button rather than matching `form button[type=submit]`, which
  // would also catch the appearance section's Save and colour-picker submits.
  await page.evaluate(() => {
    [...document.querySelectorAll("button")]
      .find((b) => b.textContent?.trim() === "Sign out")
      .setAttribute("id", "signout-variant");
  });
  await page.addStyleTag({
    content: `
      #signout-variant:hover {
        border-color: var(--color-amber-line) !important;
        color: var(--color-amber-deep) !important;
      }
    `,
  });
  await page.mouse.move(0, 0);
  await signOut.hover();
  await page.waitForTimeout(120);
  await shoot("crop-variant-signout-hover");
}

await browser.close();
