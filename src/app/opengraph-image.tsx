import { ImageResponse } from "next/og";
import { loadBrandOgFonts } from "@/lib/og-font";
import { SITE_DESCRIPTION } from "@/lib/site-copy";
import { OgMark } from "@/lib/og-mark";
import { BRAND_DAMSON, BRAND_LINEN, PRODUCT_NAME } from "@/lib/brand-mark";

/**
 * The default share card. A link pasted into a chat is most people's first
 * sight of the product, so the name sits with the plate mark and a dinner
 * card. The menu is region-neutral — one image for every country — and
 * drawn inline because Satori does not take the marketing components' classes.
 *
 * Newsreader carries the name; Hanken carries the card and the eyebrow.
 * The name is one line, and each dish is one line: a thumbnail is this
 * image at half width, and a wrap there is a collision.
 */
export const alt = `${PRODUCT_NAME} — Dinner at Tom's, and who's bringing each dish`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const DISHES: { name: string; who: string; open?: boolean }[] = [
  { name: "Roast chicken", who: "Tom" },
  { name: "Garlic bread", who: "Nadia" },
  { name: "Something green", who: "nobody yet", open: true },
  { name: "Apple pie", who: "Ana" },
];

const INK = "#2b2226";
const QUIET = "#5c5256";
const GAP = "#744914";

export default async function Image() {
  const fonts = await loadBrandOgFonts();
  const hasNewsreader = fonts.some((font) => font.name === "Newsreader");
  const hasHanken = fonts.some((font) => font.name === "Hanken Grotesk");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: BRAND_DAMSON,
          padding: "52px 68px 56px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
          }}
        >
          <OgMark size={64} color={BRAND_LINEN} />
          <div
            style={{
              color: BRAND_LINEN,
              fontSize: 56,
              fontWeight: 600,
              lineHeight: 1,
              ...(hasNewsreader ? { fontFamily: "Newsreader" } : {}),
            }}
          >
            {PRODUCT_NAME}
          </div>
        </div>
        <div
          style={{
            marginTop: 16,
            color: "#e6d3dc",
            fontSize: 28,
            lineHeight: 1.2,
            ...(hasHanken ? { fontFamily: "Hanken Grotesk" } : {}),
          }}
        >
          {SITE_DESCRIPTION}
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flexGrow: 1,
            marginTop: 32,
            background: BRAND_LINEN,
            padding: "32px 48px 28px",
          }}
        >
          <div
            style={{
              color: INK,
              fontSize: 36,
              fontWeight: 600,
              lineHeight: 1.1,
              ...(hasNewsreader ? { fontFamily: "Newsreader" } : {}),
            }}
          >
            Dinner at Tom&rsquo;s
          </div>
          <div
            style={{
              display: "flex",
              height: 2,
              marginTop: 18,
              background: "#e3d9cc",
              width: "100%",
            }}
          />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flexGrow: 1,
              justifyContent: "space-between",
              paddingTop: 18,
              paddingBottom: 6,
            }}
          >
            {DISHES.map((dish) => (
              <div
                key={dish.name}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  ...(hasHanken ? { fontFamily: "Hanken Grotesk" } : {}),
                }}
              >
                <div
                  style={{
                    color: INK,
                    fontSize: 34,
                    fontWeight: 600,
                    lineHeight: 1.15,
                  }}
                >
                  {dish.name}
                </div>
                <div
                  style={{
                    color: dish.open ? GAP : QUIET,
                    fontSize: 32,
                    fontWeight: dish.open ? 600 : 400,
                    lineHeight: 1.15,
                  }}
                >
                  {dish.who}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...size, ...(fonts.length ? { fonts } : {}) },
  );
}
