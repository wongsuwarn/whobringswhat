import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { geocodePostcode } from "@/lib/weather";
import { mapWindow, TILE_SIZE } from "@/lib/static-map";

/**
 * The destination thumbnail behind `StaticMap` — one same-origin image for
 * the dashboard's focal gathering.
 *
 * **This route exists to keep a promise, not to save a dependency.** Every
 * ordinary way to put a map on a page (a Google/Mapbox embed, a Leaflet
 * canvas, even a bare `<img src="https://tile.openstreetmap.org/...">`)
 * makes the *viewer's browser* talk to a third party on every page view.
 * /trust and /privacy say that doesn't happen here, and they enumerate the
 * services that are involved. So the tiles are fetched **server-side** and
 * re-served from this origin: the browser makes one request, to us, and the
 * tile server never sees a visitor at all — only this app, asking for the
 * tiles around one postcode.
 *
 * The output is an SVG rather than a stitched raster because stitching would
 * need an image library: an SVG can simply place the fetched tiles side by
 * side as data URIs, draw the marker, and carry the required OpenStreetMap
 * attribution inside the picture where it can't be hidden by surrounding UI.
 *
 * Written against the OSM tile usage policy
 * (<https://operations.osmfoundation.org/policies/tiles/>), which permits a
 * caching proxy provided it identifies itself contactably and honours the
 * minimum seven-day TTL — both below. Only the tiles a viewer is actually
 * looking at are ever requested; nothing is pre-seeded, archived or served
 * offline, which is what the policy forbids as bulk downloading.
 */

/** Contactable, specific, never a library default or a browser string. */
const USER_AGENT =
  "WePackTogether/1.0 (+https://whobringswhat.app; contact: hello@wepacktogether.com)";

/** The policy's minimum TTL, applied to both the upstream fetch and ours. */
const TTL_SECONDS = 60 * 60 * 24 * 7;

const FETCH_TIMEOUT_MS = 3000;

/**
 * Nothing but a real image is cacheable. The 200 is a public postcode's map
 * and is deliberately shared-cacheable (see below); every other branch is
 * conditional on who's asking or on a transient upstream failure, and an
 * edge that cached one would starve signed-in viewers of the map with
 * nothing to explain why.
 */
const NO_CACHE = { "Cache-Control": "private, no-store" };

/** A UK postcode and nothing else — this is a public GET. */
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

async function fetchTile(z: number, x: number, y: number): Promise<string | null> {
  try {
    const res = await fetch(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`, {
      headers: { "User-Agent": USER_AGENT },
      next: { revalidate: TTL_SECONDS },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ postcode: string }> },
) {
  const { postcode } = await params;
  const clean = decodeURIComponent(postcode).trim();
  if (!POSTCODE.test(clean)) {
    return NextResponse.json({ error: "not found" }, { status: 404, headers: NO_CACHE });
  }

  // Signed in only. Not because a map of a public postcode is a secret — it
  // isn't, and this deliberately doesn't check *which* trip you're looking
  // at — but because an open endpoint over ~1.8m UK postcodes is exactly the
  // systematic fetching the OSM tile policy forbids, and we are the party
  // that would be doing it. An <img> on our own page carries the session
  // cookie, so this costs the feature nothing.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "not found" }, { status: 404, headers: NO_CACHE });
  }

  const coords = await geocodePostcode(clean);
  if (!coords) {
    return NextResponse.json({ error: "not found" }, { status: 404, headers: NO_CACHE });
  }

  const view = mapWindow(coords.lat, coords.lon);
  const tiles = await Promise.all(
    view.tiles.map(async (t) => ({ ...t, href: await fetchTile(t.z, t.x, t.y) })),
  );
  // A tile that failed simply leaves its patch of ground blank; a window with
  // none at all isn't a map, so say so rather than serving an empty frame.
  const drawn = tiles.filter((t) => t.href !== null);
  if (drawn.length === 0) {
    return NextResponse.json({ error: "unavailable" }, { status: 502, headers: NO_CACHE });
  }

  const { width, height, marker } = view;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Map of the area around ${clean}">
<rect width="${width}" height="${height}" fill="#e8e5dd"/>
${drawn
  .map(
    (t) =>
      `<image href="${t.href}" x="${t.left}" y="${t.top}" width="${TILE_SIZE}" height="${TILE_SIZE}" preserveAspectRatio="none"/>`,
  )
  .join("\n")}
<circle cx="${marker.x}" cy="${marker.y}" r="7" fill="#ffffff" fill-opacity="0.9"/>
<circle cx="${marker.x}" cy="${marker.y}" r="4.5" fill="#1d5b45"/>
<rect x="0" y="${height - 13}" width="${width}" height="13" fill="#ffffff" fill-opacity="0.78"/>
<text x="${width - 4}" y="${height - 4}" text-anchor="end" font-family="system-ui, sans-serif" font-size="8.5" fill="#4a4a45">&#169; OpenStreetMap contributors</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      // `public` despite the sign-in gate above, deliberately: a picture of a
      // public postcode is not sensitive, and a shared-cache hit is a
      // request that never reaches OpenStreetMap at all — which is the whole
      // point of the gate. The seven days is the policy's own minimum TTL.
      "Cache-Control": `public, max-age=${TTL_SECONDS}, s-maxage=${TTL_SECONDS}`,
      // No script can run inside an <img>-rendered SVG anyway; this says so
      // out loud for any future path that renders it another way.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
