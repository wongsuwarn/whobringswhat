import { ImageResponse } from "next/og";
import { createClient } from "@supabase/supabase-js";
import { previewTripByToken, resolveMemberInviteToken } from "@/lib/data/trips";
import { formatTimeOfDay, formatTripDates } from "@/lib/dates";
import { loadBrandOgFonts } from "@/lib/og-font";
import { OgMark } from "@/lib/og-mark";
import { BRAND_DAMSON, BRAND_LINEN, PRODUCT_NAME } from "@/lib/brand-mark";

/**
 * The invite card. A join link is pasted into a group chat, and the unfurl
 * is the first thing everyone sees — before this, it was a blank preview.
 * "You're invited · trip name · dates · N going" does more work in that
 * moment than any landing page can.
 *
 * Runs on a bare anon client (no cookies here, and none needed —
 * preview_trip_by_token is the same anon-granted RPC the join page itself
 * uses, so this shows exactly what following the link would show). A dead
 * token falls back to the generic card rather than erroring the unfurl.
 * Falls back again to resolve_member_invite_token (0097/0099) for a
 * per-member link — that unfurl matters just as much, since it's what
 * shows up when the invite email itself gets forwarded or previewed.
 */
export const alt = "You're invited — Who Brings What";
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

  let name = "A shared plan";
  let subline = "Come see who's bringing what";
  let overline = "You're invited";
  try {
    let preview = await previewTripByToken(supabase, token);
    if (!preview) {
      const memberResolution = await resolveMemberInviteToken(supabase, token);
      preview = memberResolution?.preview ?? null;
      if (memberResolution) {
        overline = `You're invited to join as ${memberResolution.preselectName}`;
      }
    }
    if (preview) {
      name = preview.name;
      const dates = formatTripDates(
        preview.start_date,
        preview.end_date,
        preview.date_precision,
      );
      const going = `${preview.members.length} going`;
      // Dates and a start time are only sometimes there. With neither, say
      // who's bringing what rather than a bare "4 going". preview_trip_by_token
      // does not return is_dinner, so this cannot branch on packing.
      subline =
        [dates, formatTimeOfDay(preview.start_time)].filter(Boolean).join(" · ") ||
        "Come see who's bringing what";
      subline += ` · ${going}`;
    }
  } catch {
    // A broken token still unfurls as a branded card; the page itself
    // explains the link is dead.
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
          {overline}
        </div>
        <div
          style={{
            marginTop: 10,
            color: "#2b2226",
            fontSize: 76,
            fontWeight: 600,
            lineHeight: 1.05,
            ...(hasNewsreader ? { fontFamily: "Newsreader" } : {}),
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
