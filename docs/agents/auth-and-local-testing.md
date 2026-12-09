# Auth, accounts and local testing

> **Covers:** email confirmation and SMTP, test accounts (the admin-API SAFETY rule itself is in `AGENTS.md`), the service-role key, Google sign-in, and REFERENCE notes for the Mac Studio / MacBook Air / Tailscale dev setup and the `chrome-devtools-axi` tool.
> **Read when:** before testing sign-up/sign-in, creating or deleting test accounts, testing with two sessions, or driving a browser against the dev server.

## Service-role key

`SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API in the dashboard) is set
in production, so `deleteAccountAction` works fully there. It isn't set in
local `.env.local`. Without it, `deleteAccountAction` stops before changing
any data: it redirects back to `/account` with an error and leaves the
user's trips and account untouched. Everything else works locally without
it. Add it to `.env.local` (never commit it, never
prefix it `NEXT_PUBLIC_`, never give it to Vercel Preview) to exercise that
path in local dev.

## Email and test accounts

  Email links land on `/auth/confirm` (handles both `?code=` exchange and
  the `token_hash` template). Supabase email confirmation is ON, and custom
  SMTP is configured (Authentication → Emails → SMTP Settings) through Resend
  — `smtp.resend.com`, sending as `hello@wepacktogether.com` — so
  confirmation mail reaches real invitees, not just project-team addresses;
  the project's rate limit is 30 emails/hour. Don't turn off "Confirm
  email" to test on the live project: Vercel Production uses that
  project, so that would change sign-up for the live site. Every Preview
  build (each PR, and `main` itself) uses a separate staging project.
  For second accounts, use
  `+tag` plus-addresses of the founder's email (`FOUNDER_EMAIL`), or a test account
  confirmed directly. Fastest of all when a script (not the browser) can
  create a plus-address test account: sign up, then confirm it directly with
  the admin API —
  `admin.auth.admin.updateUserById(userId, { email_confirm: true })` (or
  `createUser({ email_confirm: true })` up front) using a service-role
  client (`SUPABASE_SERVICE_ROLE_KEY`, see above) — no email round-trip at
  all, and it sidesteps confirmation mail sometimes arriving minutes late
  in this inbox. **SAFETY:** any destructive admin-API call (delete, ban, destructive mutation of an account) is governed by the hard rule in `AGENTS.md` — assert the test-account pattern first, abort loudly otherwise.

## Reference: two sessions, the Mac Studio / MacBook Air / Tailscale setup, and browser tooling

  Two sessions in
  one browser: use two different *hostnames* for the same server — separate
  cookie jars (cookies ignore the port, so a second port won't do it).
  `localhost:3000` and `127.0.0.1:3000` are the obvious pair **and are the
  wrong ones in this project's actual setup**: the dev server runs on the Mac
  Studio while the browser is on a MacBook Air over Tailscale, so anything
  loopback is `ERR_CONNECTION_REFUSED` in the browser even though `curl` on
  the server gets a clean 200. Reach it on the Tailscale IP
  (`http://<dev-box-tailscale-ip>:3000`) and, for the second jar, the MagicDNS name
  (`http://<dev-box>.<tailnet>.ts.net:3000`) — or the LAN address when both
  machines are on the same network.

  **Sign up at the MagicDNS name, never the IP** —
  `http://<dev-box>.<tailnet>.ts.net:3000/signup`. Cloudflare sits in front
  of Supabase and **blocks any auth request whose `redirect_to` holds a raw IP
  literal**, returning a 403 `Attention Required! | Cloudflare` HTML page.
  `signUp` builds `emailRedirectTo` from the request host
  (`src/app/login/actions.ts:42-51`), so loading the app on the IP poisons
  every signup: supabase-js tries to `.json()` that HTML, fails, and returns
  an error whose message is `Unexpected token '<', "<!DOCTYPE "... is not
  valid JSON` — which the action then shows verbatim in `?error=`. It reads
  like a broken app and isn't one. Measured with an invalid-email probe (so
  nothing could be created), same key, same endpoint, only `redirect_to`
  varying:

  | `redirect_to` host | Response |
  | --- | --- |
  | `<dev-box-tailscale-ip>:3000`, `<dev-box-tailscale-ip>` (any path) | **403 `text/html`** |
  | `<dev-box>.<tailnet>.ts.net:3000` | 422 `application/json` |
  | `localhost:3000` | 422 `application/json` |
  | `wepacktogether.com` | 422 `application/json` |

  Any *hostname* passes; the IP literal alone trips it, port or no port. This
  is an edge rule, not the Supabase redirect allow-list — adding the IP to
  Authentication → URL Configuration does not help, because the request never
  reaches Supabase. Browser-automation tooling needs
  permission granted per host, and `resize_window` doesn't work across that
  link at all: for narrow/mobile checks, load the app in a fixed-width
  `<iframe>` instead, where media queries resolve against the iframe's own
  viewport.

  **Every Tier-1 optimistic control (`EnhancedForm`'s dispatch path —
  claim/status/quantity/etc.) silently no-ops when the app is reached over
  plain `http://` on a non-`localhost` hostname** — both the Tailscale IP
  and the MagicDNS name above are plain HTTP, which Chrome does not treat
  as a secure context, so `crypto.randomUUID()` (used to mint each RPC's
  `p_mutation_id`, `TripStoreProvider.tsx`) is `undefined` and `dispatch`
  throws synchronously inside the click handler — before `preventDefault()`
  ever runs. The click *looks* like nothing happened (no network request,
  no visible error, `EnhancedForm`'s own fallback POST never fires because
  the throw happens before it), and this is easy to mistake for a bug in
  whatever control you're testing. Confirmed live during
  `wpt-unset-quantity-claim-tally`: minutes lost suspecting a hydration
  mismatch (the `<body style>` diff a browser-automation extension injects,
  itself harmless and unrelated) before finding the real cause by calling
  the trip store's `dispatch` directly from the console and reading the
  thrown `TypeError`. Work around it for a test session by polyfilling
  before interacting — `crypto.randomUUID = () => "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => (c==="x"?Math.random()*16|0:(Math.random()*16|0)&0x3|0x8).toString(16))`
  — or drive the RPC directly instead of through the UI. Plain (non-
  `EnhancedForm`) server-action forms are unaffected, since they never call
  `crypto.randomUUID()` themselves.
- **`chrome-devtools-axi` (the CLI browser-automation tool, distinct from the
  `claude-in-chrome` MCP tools above): two non-obvious things, found live
  verifying migration 0118.** (1) `CHROME_DEVTOOLS_AXI_SESSION=<name>` gives
  a genuinely separate cookie jar (its own bridge process, port, and on-disk
  state) — simpler than the hostname trick above when the tool being used is
  this one rather than `claude-in-chrome`: `export
  CHROME_DEVTOOLS_AXI_SESSION=member1` for one login,
  `CHROME_DEVTOOLS_AXI_SESSION=member2` for a second, both against plain
  `localhost`. (2) **`chrome-devtools-axi screenshot <path>` silently no-ops
  outside `os.tmpdir()`, and reports success anyway.** The underlying
  `chrome-devtools-mcp` server validates every output path against a
  workspace-root allowlist (`McpContext.js`'s `validatePath`) that always
  includes the OS temp dir but — since this CLI's bridge never negotiates
  MCP `roots` — nothing else, so a path anywhere in a project worktree is
  rejected with `Access denied: path ... is not within any of the
  configured workspace roots.` The CLI's own `handleScreenshot` doesn't
  surface that: the rejection comes back as a plain string in the tool
  result rather than a thrown error, so `chrome-devtools-axi` prints
  `screenshot: <path>` and exits 0 with no file ever written — confirmed by
  querying the bridge's `/call` HTTP endpoint directly. Screenshot to a
  `/tmp` path (`chrome-devtools-axi screenshot /tmp/x.png`) and `mv` it into
  `.pr-assets/...` afterward; don't trust the tool's own success message as
  proof a file landed where you asked. (3) **`resize <w> <h>` does not give a
  true narrow viewport** — resizing the browser *window* floors out around
  500px, so a `resize 390 844` silently leaves `document.documentElement.
  clientWidth` at 500 and every mobile check is measured at the wrong width.
  Use `emulate --viewport "390x844x3,mobile,touch"` instead, which sets real
  device metrics (verified: `innerWidth` 390, `devicePixelRatio` 3), and
  assert the width in the same call rather than assuming it took.

## Google sign-in

- **Google sign-in**: `signInWithGoogle` (`src/app/login/actions.ts`) calls
  `supabase.auth.signInWithOAuth`, then redirects the browser straight to
  the URL Supabase returns — no extra route needed, since the callback
  reuses `/auth/confirm`'s existing `?code=` exchange. The
  `GoogleSignInButton` (`src/components/GoogleSignInButton.tsx`) is on
  login, signup, and the join card, each passing through its own `next`.
  Skips email confirmation entirely, since a Google account is already
  verified — the main reason it's worth having, given the confirmation-email
  caveat above. Enabled and confirmed working end-to-end in production
  (Google provider on in Supabase, OAuth client + consent screen branding
  set up in Google Cloud Console, callback URL
  `https://zgotvoppabxdoaorhxwx.supabase.co/auth/v1/callback` registered
  there). One caveat when testing from a non-`localhost` dev address, and it
  is **the same IP-literal problem as the signup one above**: a bare
  IP-literal entry in Supabase's `redirect_to` allow-list
  (`http://<dev-box-tailscale-ip>:3000/**`, this Mac's Tailscale address) never took
  effect however it was configured — the flow kept falling back to the
  project's Site URL. That was originally read as the allow-list being
  unreliable; it is really Cloudflare refusing IP-literal `redirect_to`
  values at the edge, so the entry can't help. Use the MagicDNS name, real
  HTTPS domains (`wepacktogether.com`, `www.` too) or plain `localhost` —
  all fine — and don't spend more time on the allow list.
