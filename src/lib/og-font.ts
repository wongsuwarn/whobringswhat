type OgFont = {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 600;
  style: "normal";
};

/**
 * Loads one static Google Fonts instance for Satori. The browser never sees
 * this request: generated images need raw TTF bytes and ImageResponse does
 * not support the self-hosted WOFF2 files used by the site itself.
 */
async function loadGoogleFont(
  family: string,
  weight: 400 | 600,
): Promise<OgFont | null> {
  try {
    const cssFamily = family.replaceAll(" ", "+");
    // An error status usually carries an HTML or text body. Read neither:
    // handed to Satori as font bytes, it fails the whole image.
    const cssRes = await fetch(
      `https://fonts.googleapis.com/css2?family=${cssFamily}:wght@${weight}`,
    );
    if (!cssRes.ok) return null;
    const css = await cssRes.text();
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!url) return null;
    const fontRes = await fetch(url);
    if (!fontRes.ok) return null;
    const data = await fontRes.arrayBuffer();
    return { name: family, data, weight, style: "normal" };
  } catch {
    return null;
  }
}

/**
 * The share-image version of Weather Slate's type boundary: Newsreader for
 * first contact and named gatherings, Hanken for working prose, IBM Plex
 * Mono for structural captions. Callers omit the family declaration when
 * that family is absent and let Next supply its default font when all
 * fetches fail.
 */
export async function loadBrandOgFonts(): Promise<OgFont[]> {
  const fonts = await Promise.all([
    loadGoogleFont("Newsreader", 600),
    loadGoogleFont("Hanken Grotesk", 400),
    loadGoogleFont("Hanken Grotesk", 600),
    loadGoogleFont("IBM Plex Mono", 600),
  ]);
  return fonts.filter((font): font is OgFont => font !== null);
}
