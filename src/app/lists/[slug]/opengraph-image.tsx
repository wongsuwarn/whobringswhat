import { ImageResponse } from "next/og";
import { createClient } from "@supabase/supabase-js";
import { previewTemplateBySlug } from "@/lib/data/trips";
import { templateProvenanceLine } from "@/lib/templates";
import { loadBrandOgFonts } from "@/lib/og-font";
import { OgMark } from "@/lib/og-mark";
import { BRAND_DAMSON, BRAND_LINEN, PRODUCT_NAME } from "@/lib/brand-mark";

/**
 * The unfurl for a web-published list — same visual language as the join
 * card, since for someone seeing a shared /lists link in a chat or a search
 * result this is their first sight of the brand. Runs on a bare anon client
 * (no cookies needed — preview_template_by_slug is anon-granted, so this
 * shows exactly what following the link would show). A dead slug falls back
 * to the generic branded card rather than erroring the unfurl.
 */
export const alt = `A shared list — ${PRODUCT_NAME}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );

  let name = "A shared list";
  let subline = "A real group's list — start your own from it";
  try {
    const preview = await previewTemplateBySlug(supabase, slug);
    if (preview) {
      name = preview.name;
      const provenance = templateProvenanceLine({
        ...preview,
        trip_location: null,
      });
      const count = `${preview.items.length} item${preview.items.length === 1 ? "" : "s"}`;
      subline = [provenance, count].filter(Boolean).join(" · ");
    }
  } catch {
    // A broken slug still unfurls as a branded card; the page itself 404s.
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
          A shared list
        </div>
        <div
          style={{
            marginTop: 10,
            color: "#2b2226",
            fontSize: 76,
            fontWeight: 600,
            lineHeight: 1.05,
            ...(hasHanken ? { fontFamily: "Hanken Grotesk" } : {}),
          }}
        >
          {name}
        </div>
        <div
          style={{
            marginTop: 20,
            color: "#5c5256",
            fontSize: 34,
          }}
        >
          {subline}
        </div>
      </div>
    ),
    { ...size, ...(fonts.length ? { fonts } : {}) },
  );
}
