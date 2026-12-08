/**
 * Offline support, scoped honestly:
 *
 *  - Page navigations and build assets are network-first with a cache
 *    fallback, so every screen you visited with signal is still readable at
 *    the campsite. (Not cache-first even for /_next/static: dev-server chunk
 *    URLs aren't content-hashed, so cache-first would serve stale code all
 *    through development.)
 *  - Non-GET requests (server actions) are never touched here — the tick
 *    queue in the page handles the one offline write that matters.
 *
 * RSC client-navigation fetches share their URL with the HTML document, so
 * only real navigations (request.mode === "navigate") are cached — caching
 * both under one key would poison the fallback.
 */

// Bumped when the cached shape or the fallback changes — activate()
// deletes every cache that isn't this one, which also clears saved
// pages that have since gone stale.
const CACHE = "wpt-v3";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

/**
 * Shown when a page isn't cached and the network didn't answer.
 *
 * It has to distinguish two very different situations, because saying
 * "you're offline" to someone with four bars is just a lie and sends them
 * to check their signal instead of trying again:
 *
 *   - the device really is offline  → say so; other pages still work
 *   - the device is online, the server isn't answering → say *that*
 *
 * The second case is also what a stale cache looks like from the inside: a
 * saved copy of a page can list a trip that has since been deleted, and
 * tapping it lands here. Hence the "may be out of date" line and a way back.
 */
function fallbackPage() {
  const offline = !self.navigator.onLine;
  const heading = offline ? "You're offline" : "Can't reach Who Brings What";
  const detail = offline
    ? "This page wasn't saved while you had signal, so there's no copy to show. Pages you've already opened still work."
    : "Your connection is fine, but the app didn't answer. It may be down, or this page may no longer exist — anything you're seeing from a saved copy could be out of date.";

  return `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} — Who Brings What</title>
<body style="font-family:'Hanken Grotesk',-apple-system,system-ui,sans-serif;background-color:#f6f0e6;background-image:linear-gradient(rgba(110,47,80,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(110,47,80,.05) 1px,transparent 1px);background-size:24px 24px;color:#2b2226;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="text-align:center;padding:24px;max-width:36ch;border-top:1px solid #bfb2a3">
<p style="font-family:Newsreader,Georgia,serif;font-size:18px;font-weight:600;color:#2b2226">Who Brings What</p>
<h1 style="font-size:22px;margin:8px 0">${heading}</h1>
<p style="color:#5c5256;font-size:14px;line-height:1.5">${detail}</p>
<p style="margin-top:20px;display:flex;gap:8px;justify-content:center">
<a href="" style="background:#6e2f50;color:#fff;text-decoration:none;border-radius:999px;padding:10px 18px;font-size:14px;font-weight:600">Try again</a>
<a href="/" style="border:1px solid #bfb2a3;color:#2b2226;text-decoration:none;border-radius:10px;padding:10px 18px;font-size:14px;font-weight:600">Your trips</a>
</p>
</div>
</body>`;
}

/**
 * A cache hit on a navigation is bytes indistinguishable from a live page —
 * same markup, same numbers, possibly stale ones. This stamps a quiet,
 * honest banner onto the served copy so a scout can tell "saved" from
 * "live" without having to notice their own signal bars.
 *
 * Appended as the LAST child of `<body>`, not the first: this app's root
 * layout renders a hidden metadata-boundary div as body's actual first
 * child, and inserting there collided with it — React's hydration treated
 * the banner as a mismatched copy of that div and silently discarded it
 * (confirmed live). A trailing extra sibling sits after every node React
 * expects to hydrate, so it's adopted as inert extra markup instead.
 */
function markAsStale(html) {
  const banner = `<div style="position:sticky;bottom:0;z-index:2147483647;background:#f6ecd8;color:#744914;font-family:'Hanken Grotesk',-apple-system,system-ui,sans-serif;font-size:13px;line-height:1.4;text-align:center;padding:8px 16px;border-top:1px solid #d6bd98">Saved copy — anything you're seeing from a saved copy could be out of date.</div>`;
  return html.replace(/(<\/body>)/i, `${banner}$1`);
}

async function withStaleBanner(response) {
  const contentType = response.headers.get("Content-Type") || "";
  if (!contentType.includes("text/html")) return response;

  const html = await response.text();
  if (!/<body[\s>]/i.test(html)) return response;

  const headers = new Headers(response.headers);
  headers.delete("Content-Length");

  return new Response(markAsStale(html), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        try {
          const res = await fetch(request);
          if (res.ok) cache.put(request, res.clone());
          return res;
        } catch {
          const hit = await cache.match(request);
          if (hit) return hit;
          throw new Error("offline, uncached asset");
        }
      }),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const res = await fetch(request);
          if (res.ok) cache.put(request, res.clone());
          return res;
        } catch {
          const hit = await cache.match(request);
          if (hit) return withStaleBanner(hit);
          return new Response(fallbackPage(), {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        }
      })(),
    );
  }
});
