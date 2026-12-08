#!/usr/bin/env node
/**
 * Standard visual-verification capture.
 *
 * Renders the standard page set at two real viewports and writes
 * `<label>-<page>-<viewport>.png` into an output directory, so the
 * implementing worker and firstmate can each produce a comparable set from
 * the same command.
 *
 *   npm run capture -- --label before --out .pr-assets/<slug>
 *   npm run capture -- --label after  --out .pr-assets/<slug>
 *
 * Signed-out pages need nothing. Authenticated pages need the QA account:
 *   WPT_QA_EMAIL / WPT_QA_PASSWORD  (in ~/.config/wpt/capture.env, never committed)
 *
 * Two capture modes, and the split is load-bearing — measured, not assumed:
 *
 *   "settle" (marketing pages): the page's motion is scroll-driven
 *     (`animation-timeline: view()`). A capture taken at scrollTop 0 renders
 *     every below-fold block in its *taken-away* state — the dark band's chat
 *     and list come out as a labelled white rectangle. Walking the page and
 *     returning to the top is byte-identical to never scrolling. Only
 *     finishing at the bottom and staying there resolves them.
 *
 *   "flow" (app pages): must be captured at scrollTop 0. The app's sticky
 *     chrome (GroupSections' section captions, ListDesktopRailLayout's rail,
 *     ItemSheet's footer, the bulk bar) renders wherever the scroll left it,
 *     so a bottom-scrolled full-page shot displaces section captions into the
 *     middle of the wrong section and covers rows. At scrollTop 0 they sit in
 *     their natural flow position.
 */
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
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
const ONLY = arg("only") ? new Set(arg("only").split(",")) : null;
const BYPASS = process.env.VERCEL_AUTOMATION_BYPASS_SECRET ?? "";

const VIEWPORTS = [
  { tag: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  {
    tag: "mobile",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  },
];

/**
 * Resolve fixture ids from the database, never from the DOM — the DOM is the
 * thing under change, so it must not also be the index into the fixture.
 */
async function resolveFixture() {
  const email = process.env.WPT_QA_EMAIL;
  const password = process.env.WPT_QA_PASSWORD;
  if (!email || !password) return null;

  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`QA sign-in failed: ${error.message}`);

  const { data: trips } = await sb
    .from("trips")
    .select("id, name, share_token, is_demo")
    .eq("is_demo", false)
    .order("start_date");
  // An account holding no real gathering is a legitimate fixture, not a
  // broken one: the dashboard's first-timer state (nothing but samples, or
  // nothing at all) is exactly what such an account exists to show. Capture
  // the one page that state has rather than refusing the whole authenticated
  // set. Credentials missing is still a different path — that captures the
  // signed-out pages only.
  const trip = trips?.[0];
  if (!trip) {
    console.error(
      "fixture: account holds no real gathering — authenticated set is the dashboard only",
    );
    return { email, password, trip: null, list: null, item: null, solo: null };
  }

  const { data: lists } = await sb
    .from("lists")
    .select("id, name")
    .eq("trip_id", trip.id)
    .is("owner_member_id", null)
    .order("created_at")
    .limit(1);
  const list = lists?.[0];

  const { data: items } = await sb
    .from("items_visible")
    .select("id, name")
    .eq("list_id", list?.id ?? "00000000-0000-0000-0000-000000000000")
    .order("name")
    .limit(1);

  // The standard set includes the genuinely-solo branch of the list header.
  // Resolve that second fixture by membership shape, while keeping the group
  // fixture above as the earliest real gathering from the report's design.
  let solo = null;
  for (const candidate of trips ?? []) {
    if (candidate.id === trip.id) continue;
    const { count } = await sb
      .from("trip_members_visible")
      .select("id", { count: "exact", head: true })
      .eq("trip_id", candidate.id)
      .eq("is_dependent", false);
    if (count === 1) {
      const { data: soloLists } = await sb
        .from("lists")
        .select("id, name")
        .eq("trip_id", candidate.id)
        .is("owner_member_id", null)
        .order("created_at")
        .limit(1);
      if (soloLists?.[0]) solo = { trip: candidate, list: soloLists[0] };
      break;
    }
  }

  return { email, password, trip, list, item: items?.[0], solo };
}

function pageSet(fx) {
  const set = [
    { name: "landing", url: "/", auth: false, mode: "settle" },
    { name: "howitworks", url: "/how-it-works", auth: false, mode: "settle" },
    { name: "login", url: "/login", auth: false, mode: "flow" },
  ];
  if (fx?.trip?.share_token) {
    set.push({ name: "join", url: `/join/${fx.trip.share_token}`, auth: false, mode: "flow" });
  }
  if (fx) {
    set.push({ name: "dashboard", url: "/", auth: true, mode: "flow" });
    if (fx.trip) {
      set.push({ name: "trip", url: `/trips/${fx.trip.id}`, auth: true, mode: "flow" });
    }
    if (fx.trip && fx.list) {
      const list = `/trips/${fx.trip.id}/lists/${fx.list.id}`;
      set.push({ name: "list", url: list, auth: true, mode: "flow" });
      if (fx.item) {
        // Sheets and dialogs are URL-driven, so the whole authenticated set is
        // GET-only: the run never writes to the shared database.
        set.push({ name: "itemsheet", url: `${list}?item=${fx.item.id}`, auth: true, mode: "flow" });
        set.push({
          name: "dialog",
          url: `${list}?item=${fx.item.id}&confirm=delete-item`,
          auth: true,
          mode: "flow",
        });
      }
    }
    if (fx.solo) {
      set.push({
        name: "sololist",
        url: `/trips/${fx.solo.trip.id}/lists/${fx.solo.list.id}`,
        auth: true,
        mode: "flow",
      });
    }
    set.push({ name: "account", url: "/account", auth: true, mode: "flow" });
  }
  return ONLY ? set.filter((p) => ONLY.has(p.name)) : set;
}

function withBypass(url) {
  if (!BYPASS) return url;
  const join = url.includes("?") ? "&" : "?";
  return `${url}${join}x-vercel-protection-bypass=${BYPASS}&x-vercel-set-bypass-cookie=true`;
}

async function shoot(page, spec, vp) {
  await page.goto(withBypass(BASE + spec.url), { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);

  // The account screen truthfully renders the signed-in email. It is useful
  // UI but must never turn a committed evidence image into a credential copy.
  if (spec.name === "account" && process.env.WPT_QA_EMAIL) {
    const email = page.getByText(process.env.WPT_QA_EMAIL, { exact: true });
    if (await email.count()) await email.evaluate((node) => {
      node.textContent = "QA account email (redacted)";
    });
  }

  if (spec.mode === "settle") {
    await page.evaluate(async () => {
      const step = window.innerHeight * 0.8;
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 120));
      }
      window.scrollTo(0, document.body.scrollHeight);
      await new Promise((r) => setTimeout(r, 800));
    });
  } else {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
  }

  const state = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    overflow:
      document.documentElement.scrollWidth > document.documentElement.clientWidth,
    scrollY: window.scrollY,
    maxScroll: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
  }));
  if (state.width !== vp.viewport.width) {
    throw new Error(`${spec.name}/${vp.tag}: viewport not applied (clientWidth ${state.width})`);
  }
  if (spec.mode === "settle" && Math.abs(state.scrollY - state.maxScroll) > 1) {
    throw new Error(
      `${spec.name}/${vp.tag}: settle capture did not stay at bottom (${state.scrollY}/${state.maxScroll})`,
    );
  }
  if (spec.mode === "flow" && state.scrollY !== 0) {
    throw new Error(`${spec.name}/${vp.tag}: flow capture is displaced (scrollY ${state.scrollY})`);
  }

  const file = path.join(OUT, `${LABEL}-${spec.name}-${vp.tag}.png`);
  await page.screenshot({ path: file, fullPage: true });

  console.log(
    `${file}  clientWidth=${state.width}  hOverflow=${state.overflow}  ` +
      `mode=${spec.mode}  scrollY=${state.scrollY}/${state.maxScroll}`,
  );
  return state.overflow;
}

const fx = await resolveFixture().catch((e) => {
  console.error(`fixture: ${e.message} — capturing signed-out pages only`);
  return null;
});
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
let overflows = 0;
for (const vp of VIEWPORTS) {
  const specs = pageSet(fx);

  const anon = await browser.newContext(vp);
  // The signed-out landing plays a ~3.6s intro overlay on the first visit of
  // a browser session (`FrontDoorReveal`). It is `position: fixed`, so it
  // sits over the page wherever the capture has scrolled to, and it is not
  // dismissed by a programmatic scroll — only by a real pointer/key/wheel/
  // touch. Left alone it photographs itself on top of the closing section.
  // Pre-setting its session key is the honest fix: this run then captures
  // exactly what a returning visitor sees, which is what the settled page
  // shots are for. Watching the reveal is a separate job with its own
  // evidence; see .pr-assets/wpt-frontdoor-reveal/.
  await anon.addInitScript(() => {
    try {
      sessionStorage.setItem("wpt:frontdoor-reveal:v1", "1");
    } catch {
      // Storage unavailable — the reveal can't elect either, so nothing to do.
    }
  });
  const anonPage = await anon.newPage();
  for (const spec of specs.filter((s) => !s.auth)) {
    if (await shoot(anonPage, spec, vp)) overflows++;
  }
  await anon.close();

  if (!specs.some((s) => s.auth)) continue;
  const signedIn = await browser.newContext(vp);
  const page = await signedIn.newPage();
  await page.goto(withBypass(`${BASE}/login`));
  await page.fill('input[name="email"]', fx.email);
  await page.fill('input[name="password"]', fx.password);
  const signInStarted = Date.now();
  await Promise.all([
    page.waitForURL((u) => u.pathname === "/"),
    // Login has a Google submit before the password form. Submitting from the
    // password field targets the intended form without coupling to its copy.
    page.locator('input[name="password"]').press("Enter"),
  ]);
  console.log(`browser sign-in (${vp.tag}) completed in ${Date.now() - signInStarted}ms`);
  for (const spec of specs.filter((s) => s.auth)) {
    if (await shoot(page, spec, vp)) overflows++;
  }
  await signedIn.close();
}
await browser.close();

if (overflows) {
  console.error(`\n${overflows} page(s) overflow horizontally — see hOverflow=true above`);
  process.exit(1);
}
