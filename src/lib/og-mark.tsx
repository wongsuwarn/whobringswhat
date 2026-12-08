import { MARK_VIEWBOX, MARK_WEDGES } from "@/lib/brand-mark";

/** The plate mark for Satori-rendered share cards (plain SVG, no classes). */
export function OgMark({ size, color }: { size: number; color: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} width={size} height={size}>
      {MARK_WEDGES.map((wedge) => (
        <path
          key={wedge.d}
          d={wedge.d}
          fill={color}
          opacity={wedge.opacity}
        />
      ))}
    </svg>
  );
}
