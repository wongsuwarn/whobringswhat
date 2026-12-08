# Testing and visual checks

> **Covers:** what `npm test` covers, full-page captures with `scripts/capture-screens.mjs`, the QA fixtures, and the Linux-only visual regression snapshots and how to regenerate them.
> **Read when:** before finishing any UI change, and whenever you change anything `ItemRow` or `AddItemForm` renders.

## Unit tests

`npm test` runs Vitest over `src/lib/**/*.test.ts` — unit tests for pure
logic functions only (no live Supabase, no React components); see
`vitest.config.mts`. `npm run test:watch` for the watch mode.

## Full-page visual verification

`scripts/capture-screens.mjs` captures the standard signed-out and authenticated
page set at desktop and true-mobile widths; commands and evidence conventions
are in `.pr-assets/README.md`. Its per-page scroll mode is load-bearing:
marketing pages must finish and stay at the bottom so scroll-driven panels are
not captured in their taken-away state, while app pages must be at the top so
sticky captions remain at their true section starts. The script asserts both.
The QA account's two real gatherings named `QA fixture — do not delete` and
`QA solo fixture — do not delete` are durable visual fixtures in the shared
project, not disposable scratch trips; do not delete them.

## Visual regression snapshots (`ItemRow`, `AddItemForm`)

There is a fourth check, and it is the only one you **cannot** run usefully on
a Mac. `e2e/visual.spec.ts` screenshots `/dev/visual` — a static harness route
rendering `ItemRow` across 14 states as one tall stack, plus `AddItemForm` —
and compares against committed baselines. It exists because PRs #199/#200
shipped layout regressions that single-state screenshot review missed: #200's
avatar drifted *row to row*, which is structurally invisible in a curated
one-row shot and obvious in a 14-row one. Fixed in #201; this is what stops
the next one.

**Baselines are bound to one exact container image, not merely to "Linux".**
Body copy is the system UI stack (`-apple-system, …, system-ui`,
`globals.css`), so a macOS render and a Linux render disagree outright —
Playwright suffixes baselines by platform (`…-chromium-linux.png`), so a Mac
run doesn't even *compare*, it writes an unusable second set. Measured: two
different *Linux* images disagree by ~22px of height from font metrics alone.
Only `*-linux.png` is committed; `*-darwin.png` is gitignored so a local run
can't add one by accident.

So if you change anything `ItemRow` or `AddItemForm` renders, CI goes red
until you regenerate the baselines **in the pinned image** and commit them in
the same change:

```
npx next build                                    # the route is prerendered
npx next start -p 3210 &                          # server on the host
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$PWD":/work -w /work \
  mcr.microsoft.com/playwright:v1.62.1-noble \
  npx playwright test --update-snapshots \
  --config=<(sed 's|127.0.0.1:3210|host.docker.internal:3210|' playwright.config.ts)
```

The `host.docker.internal` rewrite is the one thing local regeneration needs
and CI doesn't: in CI the server and the tests run inside the *same*
container, so `playwright.config.ts` ships a plain loopback `webServer` block.
**The `<(sed …)` process-substitution form above does not work from zsh on
macOS** — confirmed: `<(...)` is a `/dev/fd` entry on the *host*, so inside
the container Playwright fails to read the config with
`ENOENT … open '/proc/<pid>/fd/pipe:[…]'`. Write the rewritten config to a
real file next to `playwright.config.ts`, pass `--config` that path, and
delete it afterwards (it must not be committed).

**A red visual job is not automatically a bug.** It says pixels moved; you
decide whether you meant it. What it guarantees is that a full-list render
gets produced and looked at before merge, which is the part that was being
skipped. Review the diff for *column alignment down the stack*, not just the
row you changed — that is exactly what #200 got wrong.

The image tag is pinned in three places that must move together:
`.github/workflows/checks.yml`'s `visual` job, `@playwright/test`'s exact
version in `package.json`, and the command above. `src/app/dev/visual/
fixture.ts` is hand-maintained: adding a field to `ItemWithClaims` breaks it
at `tsc` time, which is the intended failure mode.
