/**
 * A maps "get me there" link for a destination postcode. Uses the universal
 * Google Maps URL with no origin, so it opens directions from wherever the
 * person is — the exact gesture for "most of us are driving to the destination".
 * The `?api=1` form is the documented cross-platform one and hands off to the
 * native maps app on phones.
 */
export function mapsDirectionsUrl(postcode: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    postcode,
  )}`;
}
