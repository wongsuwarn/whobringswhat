import { ImageResponse } from "next/og";
import {
  BRAND_DAMSON,
  BRAND_LINEN,
  MARK_VIEWBOX,
  MARK_WEDGES,
} from "@/lib/brand-mark";

/**
 * iPhone home-screen icon, generated at build from the same plate mark as
 * public/icon.svg (apple-touch-icon must be a raster format, and iOS rounds
 * the corners itself, so the field here is square).
 */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: BRAND_DAMSON,
        }}
      >
        <svg viewBox={MARK_VIEWBOX} width="120" height="120">
          {MARK_WEDGES.map((wedge) => (
            <path
              key={wedge.d}
              d={wedge.d}
              fill={BRAND_LINEN}
              opacity={wedge.opacity}
            />
          ))}
        </svg>
      </div>
    ),
    { ...size },
  );
}
