import { MAP_HEIGHT, MAP_WIDTH } from "@/lib/static-map";

/**
 * The destination thumbnail on the dashboard's focal gathering.
 *
 * Deliberately a plain `<img>` at a same-origin URL and nothing more: the
 * whole point of `/map/[postcode]` is that the browser never talks to a tile
 * server, so there is no script, no embed and no client component here to
 * undo that. It degrades the way any image does — no JavaScript needed, and
 * a failed fetch leaves the alt text and the Directions link beneath it.
 *
 * Square-cornered: the Kit List keeps radius for a device screen, an avatar
 * and a pill button, and a map thumbnail is none of those. Attribution is
 * drawn inside the picture by the route, where surrounding UI can't cover it.
 */
export function StaticMap({ postcode }: { postcode: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/map/${encodeURIComponent(postcode)}`}
      alt={`Map of the area around ${postcode}`}
      width={MAP_WIDTH}
      height={MAP_HEIGHT}
      // A fixed aspect box so the row never reflows when the image lands.
      className="block w-full border border-hairline bg-canvas object-cover"
      style={{ aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}` }}
      loading="lazy"
      decoding="async"
    />
  );
}
