import { defineConfig, devices } from "@playwright/test";

/**
 * Visual regression snapshots for the two components that have actually
 * regressed (`ItemRow`, `AddItemForm`), rendered from a static fixture at
 * `/dev/visual` — no Supabase, no auth, no clock, no network. See
 * `e2e/visual.spec.ts` and `src/app/dev/visual/fixture.ts`.
 *
 * Baselines are bound to one exact container image, not merely to "Linux":
 * the app's body copy is the system UI stack (`-apple-system, …, system-ui`,
 * globals.css), so a macOS render and a Linux render disagree outright, and
 * two *different* Linux images disagree by ~22px of height from font metrics
 * alone. Only `*-linux.png` baselines are committed, and both CI and local
 * regeneration must run inside `mcr.microsoft.com/playwright:v1.62.1-noble`
 * — the tag is pinned to `@playwright/test`'s version in package.json and
 * the two must be bumped together. See AGENTS.md, "Before you finish".
 *
 * The server and the tests run in the *same* container in CI, so `webServer`
 * is a plain loopback block. (Regenerating baselines locally is the one case
 * that needs container-to-host networking — that command lives in AGENTS.md.)
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3210",
  },
  expect: {
    // No budget for drifting pixels: a changed render is either intentional
    // (regenerate the baseline in the same commit) or a regression. The
    // per-pixel `threshold` stays at its default — verified that arm64- and
    // amd64-generated baselines are pixel-identical, so the default is
    // headroom for PNG encoder churn rather than a tolerance we rely on.
    toHaveScreenshot: { maxDiffPixelRatio: 0 },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 900 },
      },
    },
  ],
  webServer: {
    command: "npx next start -p 3210",
    url: "http://127.0.0.1:3210/dev/visual",
    reuseExistingServer: !process.env.CI,
    env: {
      // Same shape-valid placeholders `checks.yml` builds with — the harness
      // route never talks to Supabase, but the client module still needs the
      // pair to exist.
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_placeholder",
    },
  },
});
