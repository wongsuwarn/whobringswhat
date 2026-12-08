/**
 * Small action icons shared across the app. All 24x24 viewBox, strokeWidth
 * 2, round caps/joins, fill none — matching the pencil icon's original
 * shape (previously duplicated verbatim in TripTitle.tsx and the
 * list-detail page before this file existed).
 *
 * Minimum rendered size for any icon that is or sits inside a clickable
 * control: 16px (`h-4 w-4`). Below that it stops reading as a legible
 * shape at a glance (confirmed live with the old 11px `&larr;` breadcrumb
 * and assorted 13–15px icons scattered across the app) — anything larger
 * is fine, but nothing smaller.
 *
 * A few (TentIcon, FlameIcon) are larger decorative illustration glyphs
 * rather than action icons — sat inside a non-clickable badge, not a
 * control — so the 16px floor doesn't apply to them; everything else here
 * is still the clickable-icon convention above.
 */

type IconProps = { className?: string; style?: React.CSSProperties };

export function PencilIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  );
}

export function TrashIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}

/**
 * A personal list — nobody else on the trip can see it. A padlock is about as
 * conventional as a glyph gets, so it stands in for the words everywhere the
 * scope needs saying at a glance; it still ships with a title or a label
 * wherever it's the only signal.
 */
export function LockIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

/** Not-yet-visible state — click to reveal, matching the common password-field convention. */
export function EyeIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Currently-visible state — click to hide. */
export function EyeOffIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

export function SearchIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

export function XIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

/** "Go up one level" breadcrumb link — see AGENTS.md's Brand section on that pattern. */
export function ArrowLeftIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  );
}

/** Reordering an item up within its section. */
export function ArrowUpIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="12" y1="19" x2="12" y2="5" />
      <polyline points="5 12 12 5 19 12" />
    </svg>
  );
}

/** Reordering an item down within its section. */
export function ArrowDownIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="12" y1="5" x2="12" y2="19" />
      <polyline points="19 12 12 19 5 12" />
    </svg>
  );
}

/** Leaving a trip/event yourself — distinct from removing someone else (TrashIcon). */
export function LeaveIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

/**
 * A house — "back to your trips and events". Two call sites: a filled pine
 * circle on the mobile trip-nav bar (see TripNav.tsx), where its stroke
 * inherits `currentColor` from that white-on-pine badge rather than the usual
 * plain-text icon treatment, and the signed-in app header's own home link
 * (AppHeaderNav.tsx).
 *
 * `title` is optional and off by default because those two differ: TripNav's
 * control sits beside a visible "Home" label, so a tooltip there would only
 * repeat it, while the header's is icon-only and has no label to lean on. It
 * renders the same `<title>` + `aria-hidden` pairing `BasketIcon` and the
 * dietary glyphs already use — the accessible name comes from the wrapping
 * control either way.
 */
export function HomeIcon({ className, title }: IconProps & { title?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {title ? <title>{title}</title> : null}
      <path d="M4 11l8-7 8 7" />
      <path d="M6 9.5V20a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9.5" />
      <path d="M9.5 21v-6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6" />
    </svg>
  );
}

/** A multi-day trip away — the sample-trip card's large icon. */
export function TentIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3.5 21 14 3" />
      <path d="M20.5 21 10 3" />
      <path d="M15.5 21 12 15l-3.5 6" />
      <line x1="2" y1="21" x2="22" y2="21" />
    </svg>
  );
}

/** A single-day gathering / barbecue — the sample-event card's large icon. */
export function FlameIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  );
}

/** Two households, or anywhere a plain headcount stands in for people. */
export function UsersIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

/** Tracking coverage against what's needed — a checked-off list. */
export function ClipboardCheckIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  );
}

/** Night-time / the evening before. */
export function MoonIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

/** Grabbing things on the way out the door. */
export function BagIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  );
}

/** A trip or event on the calendar — the account page's "Gatherings" stat. */
export function CalendarIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

/**
 * Generic trip-vs-event type marker (not the sample-card TentIcon/
 * FlameIcon, which depict a specific scenario). Both share the same
 * calendar frame as CalendarIcon; TripIcon highlights a *range* of days,
 * EventIcon highlights a single day — the same range-vs-single-date
 * distinction date pickers already use, so it reads without a caption.
 */
export function TripIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <rect x="6" y="13" width="12" height="4" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** See TripIcon — single highlighted day, for an event. */
export function EventIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <circle cx="12" cy="15" r="2.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Offering a spare to the group — the account page's "Spares offered" stat. */
export function GiftIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13" />
      <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
      <path d="M12 8H7.5a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8Z" />
      <path d="M12 8h4.5a2.5 2.5 0 0 0 0-5C13 3 12 8 12 8Z" />
    </svg>
  );
}

/** Sending a link out to another app — the invite link's secondary share button. */
export function ShareIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
    </svg>
  );
}

/**
 * A hand-drawn marker arrow, single stroke. Default swoops right;
 * `variant="up"` is a short upward stroke.
 *
 * Not an action icon — a marker mark, so it keeps its own viewBoxes and
 * stroke rather than the 24x24 convention above. It lives here rather than
 * in `landing-mocks.tsx` (which re-exports it, so the marketing call sites
 * are unchanged) because the app now draws it too: exactly once, on the
 * trip page's first-time "new here" aside. See AGENTS.md — a *system* of
 * margin notes is deliberately not part of the app, one authored aside is.
 */
export function HandArrow({
  className = "",
  variant = "swoop",
  ...rest
}: {
  className?: string;
  variant?: "swoop" | "up";
} & React.SVGProps<SVGSVGElement>) {
  return variant === "up" ? (
    <svg
      className={className}
      viewBox="0 0 20 44"
      fill="none"
      aria-hidden="true"
      {...rest}
    >
      <path
        d="M12 41 C 7 30, 8 16, 11 5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M5 11 L 11 3.5 L 15 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg
      className={className}
      viewBox="0 0 56 24"
      fill="none"
      aria-hidden="true"
      {...rest}
    >
      <path
        d="M2 19 C 14 7, 34 4, 51 10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M43 4 L 52 10 L 42 15"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Dietary-attribute badges for a food item (0102) — simple stroke glyphs in
 * this file's own visual language, not the real trademarked
 * vegan/vegetarian/gluten-free certification marks (a licensing problem).
 * Each carries a real accessible meaning (allergy-relevant), not just
 * decoration, so each gets a `<title>` the same way `BasketIcon`
 * (`ItemRow.tsx`) does — these render inline in a row of icons, so the
 * caller wraps them for `aria-label` where a plain `<title>` isn't enough.
 * 20x20 viewBox, 1.6 stroke, matching `BasketIcon`'s own scale (these sit
 * beside it in the same badge row).
 */

/** Vegan — a sprouting two-leaf stem, distinct from the single-leaf
 * vegetarian glyph below. */
export function VeganIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <title>Vegan</title>
      <path
        d="M10 17V9 M10 9c0-3.5-2.5-5.5-6-5.5C4 7 6 9 10 9z M10 9c0-3 2-4.7 5-4.7-.2 3-1.8 4.7-5 4.7z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Vegetarian — a single leaf. */
export function VegetarianIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <title>Vegetarian</title>
      <path
        d="M10 17c0-6 1-10 6-13 1 6-1 11-6 13z M10 17c0-5-1-8.5-4-11"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Nut-free — a peanut shape with a slash through it. */
export function NutFreeIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <title>Nut-free</title>
      <path
        d="M7.2 4.3c-1.6.9-2.4 2.6-2.1 4.4-1.5.9-2.1 2.8-1.3 4.4.9 1.8 3 2.5 4.7 1.6.5.9 1.5 1.5 2.6 1.4 2-.1 3.4-1.9 3.2-3.9 1.5-.7 2.3-2.4 1.8-4-.4-1.5-1.8-2.5-3.3-2.5.1-1.7-1-3.2-2.6-3.6-1.1-.3-2.2.1-3 .8z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="3.5"
        y1="16.5"
        x2="16.5"
        y2="3.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Dairy-free — a milk carton with a slash through it. */
export function DairyFreeIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <title>Dairy-free</title>
      <path
        d="M7.5 3h5v2.3l1.2 1.6v9.6a1 1 0 01-1 1h-5.4a1 1 0 01-1-1V6.9l1.2-1.6z M7.7 8h4.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="3.5"
        y1="16.5"
        x2="16.5"
        y2="3.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Gluten-free — a wheat stalk with a slash through it. */
export function GlutenFreeIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <title>Gluten-free</title>
      <path
        d="M10 17V4 M10 6.5l-2.4-1.7 M10 6.5l2.4-1.7 M10 9.5l-2.4-1.7 M10 9.5l2.4-1.7 M10 12.5l-2.4-1.7 M10 12.5l2.4-1.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="3.5"
        y1="16.5"
        x2="16.5"
        y2="3.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Halal — a crescent, drawn as a stroke, not a certification mark. */
export function HalalIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <title>Halal</title>
      <path
        d="M12.5 4.2a6 6 0 1 0 0 11.6 5 5 0 1 1 0-11.6z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Kosher — two overlapping bowls, not a certification mark. */
export function KosherIcon({ className, style }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" className={className} style={style} aria-hidden="true">
      <title>Kosher</title>
      <path
        d="M4 8.5c0 2.2 2.2 4 6 4s6-1.8 6-4 M5.2 8.2c.6-2 2.4-3.4 4.8-3.4s4.2 1.4 4.8 3.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6.5 12.2c.8 1.6 2 2.6 3.5 2.6s2.7-1 3.5-2.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The countdown glyph beside "in 3 days" on the dashboard's focal
 * gathering — a clock face at the same 24x24 / strokeWidth-2 stroke
 * weight as everything above, with the hands set to a neutral hour so it
 * doesn't accidentally read as a specific time.
 */
export function ClockIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}
