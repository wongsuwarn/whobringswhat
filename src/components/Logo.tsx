import { MARK_VIEWBOX, MARK_WEDGES, PRODUCT_NAME } from "@/lib/brand-mark";

/**
 * The mark — "Every course covered": one plate, four wedges, four weights of
 * one colour. Geometry lives in src/lib/brand-mark.ts so this, the app icons
 * and the share cards can't drift apart.
 *
 * Draws in currentColor for light surfaces; the opacity steps carry the
 * four-parts idea in any single colour.
 */
export function LogoMark({
  size = 24,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox={MARK_VIEWBOX}
      width={size}
      height={size}
      aria-hidden="true"
      className={className}
    >
      {MARK_WEDGES.map((wedge) => (
        <path
          key={wedge.d}
          d={wedge.d}
          fill="currentColor"
          opacity={wedge.opacity}
        />
      ))}
    </svg>
  );
}

/**
 * The wordmark alone, sized against the mark it sits beside — the ratio is
 * the relationship, so a caller only ever passes the mark's own size.
 * Newsreader, semibold, ink, no wrap: the menu-card face at the one place
 * the product introduces itself.
 */
const WORDMARK_RATIO = 0.8;

export function LogoWordmark({
  size = 26,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    /* A wordmark that wraps stops being a wordmark. */
    <span
      className={`whitespace-nowrap font-display font-semibold leading-none text-ink ${className}`}
      style={{ fontSize: size * WORDMARK_RATIO }}
    >
      {PRODUCT_NAME}
    </span>
  );
}

/**
 * Mark + wordmark, for the front-door screens (landing, login, signup,
 * trust, join, share cards). The mark is always `brand` damson, which no
 * page scope recolours. AppHeader carries its own smaller pairing.
 */
export function LogoLockup({ size = 26 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-brand">
      <LogoMark size={size} />
      <LogoWordmark size={size} />
    </span>
  );
}
