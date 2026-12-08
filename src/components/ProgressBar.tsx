/** A plain "5/17" fraction reads slower than a bar at a glance — same
 * coverage math, just a visual instead of a number. Purely decorative
 * (`aria-hidden`); the fraction text next to it already carries the fact
 * for screen readers.
 *
 * `gaps` is optional and opt-in: pass it and the bar gains a second, amber
 * segment for the part of the plan that still needs a person, so one glance
 * answers "how much is covered" and "how much is still open" at once — the
 * dashboard focal's coverage pulse. Every other caller omits it and renders
 * exactly the single-fill bar it always did, down to the rounded cap on the
 * fill's leading edge. */
export function ProgressBar({
  done,
  total,
  gaps = 0,
}: {
  done: number;
  total: number;
  /** Items still needing someone. Amber, drawn straight after the covered fill. */
  gaps?: number;
}) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const gapPct = total > 0 ? Math.round((gaps / total) * 100) : 0;

  if (gapPct <= 0) {
    return (
      <span
        aria-hidden="true"
        className="block h-1.5 w-full overflow-hidden rounded-full bg-hairline"
      >
        <span
          className="block h-full rounded-full bg-ok transition-[width]"
          style={{ width: `${pct}%` }}
        />
      </span>
    );
  }

  // Two segments meeting flush: the track's own `rounded-full` +
  // `overflow-hidden` already shape both outer ends, so neither fill rounds
  // its own inner edge — a rounded cap mid-bar reads as a break in the bar
  // rather than a change of state.
  return (
    <span
      aria-hidden="true"
      className="flex h-1.5 w-full overflow-hidden rounded-full bg-hairline"
    >
      <span className="h-full bg-ok transition-[width]" style={{ width: `${pct}%` }} />
      {/* `amber-line`, the border-weight amber, not the solid `amber` a chip
          fills with: covered and open together always account for the whole
          plan, so this segment is however much *isn't* done yet — a large
          one is an ordinary early-days trip, not an alarm, and the page
          stays as calm as the plan actually is. */}
      <span
        className="h-full bg-amber-line transition-[width]"
        style={{ width: `${gapPct}%` }}
      />
    </span>
  );
}
