/**
 * Web Mercator tile maths for the dashboard's destination thumbnail.
 *
 * Pure and dependency-free, so the projection is unit-tested without a
 * network call — the route handler that actually fetches tiles does nothing
 * but turn this result into an SVG.
 *
 * Why a thumbnail at all, and why this shape: the focal gathering already
 * knows a postcode (it powers "Directions" and the forecast), and "where is
 * this place" is the one thing the index never showed. A picture of it is
 * texture the page earns rather than decoration bolted on.
 *
 * Privacy is the whole reason this is tile maths rather than an embed. A
 * Google/Mapbox/Leaflet map means the *viewer's browser* talking to a
 * third party on every page view — an IP address, a referer and, with the
 * commercial providers, a tracking surface. `/trust` and `/privacy` promise
 * that doesn't happen. So the tiles are OpenStreetMap's, fetched
 * **server-side** and re-served from this app's own origin: the browser
 * makes one same-origin request and never learns a tile server exists.
 */

/** OSM raster tiles are 256x256. */
export const TILE_SIZE = 256;

/**
 * Town-scale: roughly 3km across the thumbnail's width at UK latitudes —
 * enough to recognise where a place is without zooming so far in that it
 * becomes an unlabelled field, or so far out that it's just "Britain".
 */
export const MAP_ZOOM = 13;

/**
 * The thumbnail's own pixel window, centred on the destination.
 *
 * Sized for the widest place it's drawn rather than the narrowest: the
 * desktop rail is ~236px, but at 390px this runs nearly the full width of
 * the screen, and a 256px source upscaled to that is visibly soft. 320px
 * lands about 1:1 on a phone and downscales crisply into the rail.
 *
 * It is also a payload budget. Every pixel of window can pull in another
 * 256px tile, and a dense city tile is far heavier than a rural one —
 * measured on the live route, this window is two tiles (~45-55KB) over open
 * country and four (~197KB) over central London, where 384px wide was six.
 */
export const MAP_WIDTH = 320;
export const MAP_HEIGHT = 165;

export interface MapTile {
  /** Tile coordinates for the `{z}/{x}/{y}.png` URL. */
  x: number;
  y: number;
  z: number;
  /** Where this tile's top-left corner sits inside the window. */
  left: number;
  top: number;
}

export interface MapWindow {
  width: number;
  height: number;
  tiles: MapTile[];
  /** The destination itself, always the centre of the window. */
  marker: { x: number; y: number };
}

/** Longitude to absolute pixel x at this zoom. */
function lonToPixel(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * TILE_SIZE * 2 ** zoom;
}

/** Latitude to absolute pixel y at this zoom (Mercator). */
function latToPixel(lat: number, zoom: number): number {
  const rad = (Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI) / 180;
  const y = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
  return y * TILE_SIZE * 2 ** zoom;
}

/**
 * Every tile the window overlaps, with its offset inside that window.
 *
 * Only tiles a viewer is actually looking at are ever requested — no
 * pre-seeding of neighbouring areas or zoom levels, which the OSM tile usage
 * policy calls bulk downloading and blocks without notice.
 */
export function mapWindow(
  lat: number,
  lon: number,
  {
    zoom = MAP_ZOOM,
    width = MAP_WIDTH,
    height = MAP_HEIGHT,
  }: { zoom?: number; width?: number; height?: number } = {},
): MapWindow {
  const n = 2 ** zoom;
  const centreX = lonToPixel(lon, zoom);
  const centreY = latToPixel(lat, zoom);
  const originX = centreX - width / 2;
  const originY = centreY - height / 2;

  const firstX = Math.floor(originX / TILE_SIZE);
  const lastX = Math.floor((originX + width - 1) / TILE_SIZE);
  const firstY = Math.floor(originY / TILE_SIZE);
  const lastY = Math.floor((originY + height - 1) / TILE_SIZE);

  const tiles: MapTile[] = [];
  for (let ty = firstY; ty <= lastY; ty++) {
    // Off the top or bottom of the world there is no tile to ask for —
    // the window keeps its blank ground there rather than requesting a 404.
    if (ty < 0 || ty >= n) continue;
    for (let tx = firstX; tx <= lastX; tx++) {
      tiles.push({
        // x wraps at the antimeridian; y doesn't.
        x: ((tx % n) + n) % n,
        y: ty,
        z: zoom,
        left: tx * TILE_SIZE - originX,
        top: ty * TILE_SIZE - originY,
      });
    }
  }

  return {
    width,
    height,
    tiles,
    marker: { x: width / 2, y: height / 2 },
  };
}
