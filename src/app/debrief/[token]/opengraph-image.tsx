import { ImageResponse } from "next/og";
import { createClient } from "@supabase/supabase-js";
import { previewTripDebrief } from "@/lib/data/trips";
import { formatTripDates } from "@/lib/dates";
import { debriefChips } from "@/lib/debrief";
import { loadBrandOgFonts } from "@/lib/og-font";
import { OgMark } from "@/lib/og-mark";
import { BRAND_DAMSON, BRAND_LINEN, PRODUCT_NAME } from "@/lib/brand-mark";
import { vocab } from "@/lib/vocab";

/**
 * The shareable recap itself — the thing that actually gets posted into a
 * group chat or reshared to a Story. Same plate mark as public/icon.svg;
 * change one, change all. Runs on a bare anon client, same pattern as
 * join/[token] and lists/[slug] — preview_trip_debrief is the same
 * anon-granted RPC the debrief page uses, so this is exactly what following
 * the link shows, and it's also directly fetchable as a downloadable PNG
 * (the wrap-up screen's "Save the image" link points straight here).
 */
export const alt = `Wrapped up — ${PRODUCT_NAME}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );

  let name = "Wrapped up";
  let subline = "";
  let chips: string[] = [];
  try {
    const preview = await previewTripDebrief(supabase, token);
    if (preview) {
      name = preview.name;
      const v = vocab(preview.kind);
      subline = [
        formatTripDates(preview.start_date, preview.end_date, preview.date_precision),
        preview.location,
      ]
        .filter(Boolean)
        .join(" · ");
      // preview_trip_debrief does not return is_dinner, so the packed word stays off.
      const packedSuffix = ` ${v.packedAdj}`;
      chips = debriefChips(preview, v).map((chip) =>
        chip.endsWith(packedSuffix) ? chip.slice(0, -packedSuffix.length) : chip,
      );
    }
  } catch {
    // A broken token still unfurls as a branded card.
  }

  const fonts = await loadBrandOgFonts();
  const hasNewsreader = fonts.some((font) => font.name === "Newsreader");
  const hasHanken = fonts.some((font) => font.name === "Hanken Grotesk");
  const hasPlex = fonts.some((font) => font.name === "IBM Plex Mono");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          background: BRAND_LINEN,
          padding: "0 96px",
          ...(hasHanken ? { fontFamily: "Hanken Grotesk" } : {}),
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            color: BRAND_DAMSON,
            fontSize: 30,
            fontWeight: 600,
            ...(hasNewsreader ? { fontFamily: "Newsreader" } : {}),
          }}
        >
          <OgMark size={46} color={BRAND_DAMSON} />
          {PRODUCT_NAME}
        </div>

        <div
          style={{
            marginTop: 54,
            color: "#744914",
            fontSize: 28,
            letterSpacing: 4,
            textTransform: "uppercase",
            ...(hasPlex ? { fontFamily: "IBM Plex Mono" } : {}),
            fontWeight: 600,
          }}
        >
          Everything fits
        </div>
        <div
          style={{
            marginTop: 10,
            color: "#2b2226",
            fontSize: 72,
            fontWeight: 600,
            lineHeight: 1.05,
            ...(hasNewsreader ? { fontFamily: "Newsreader" } : {}),
          }}
        >
          {name}
        </div>
        {subline && (
          <div
            style={{
              marginTop: 18,
              color: "#5c5256",
              fontSize: 30,
            }}
          >
            {subline}
          </div>
        )}
        {chips.length > 0 && (
          <div style={{ display: "flex", gap: 14, marginTop: 30 }}>
            {chips.map((chip) => (
              <div
                key={chip}
                style={{
                  display: "flex",
                  padding: "10px 20px",
                  borderRadius: 999,
                  border: "2px solid #bfb2a3",
                  color: "#5c5256",
                  fontSize: 24,
                }}
              >
                {chip}
              </div>
            ))}
          </div>
        )}
      </div>
    ),
    { ...size, ...(fonts.length ? { fonts } : {}) },
  );
}
