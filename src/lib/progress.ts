export interface ProgressCounts {
  total: number;
  done: number;
  covered: number;
  gaps: number;
}

/**
 * Group progress is shared coverage, never a roll-up of packed state. Packed
 * status is deliberately private to each claimant, so only a solo/personal
 * checklist may use `done` as the headline count.
 */
export function progressCount(
  stats: ProgressCounts,
  isGroupView: boolean,
): number {
  return isGroupView ? stats.covered : stats.done;
}

/**
 * The word after the count. Exported so a caller that sets the fraction and
 * the word at different sizes (the Trips & events focal gathering) can't
 * drift from `progressLabel`'s own wording — shared coverage on a group
 * view, the kind's own packed word on a solo/personal one.
 */
export function progressWord(isGroupView: boolean, soloVerb: string): string {
  return isGroupView ? "covered" : soloVerb;
}

export function progressLabel(
  stats: ProgressCounts,
  {
    isGroupView,
    soloVerb,
    style = "slash",
  }: {
    isGroupView: boolean;
    soloVerb: string;
    style?: "slash" | "of";
  },
): string {
  const count = progressCount(stats, isGroupView);
  const joiner = style === "of" ? " of " : " / ";
  return `${count}${joiner}${stats.total} ${progressWord(isGroupView, soloVerb)}`;
}

export interface PersonalReadinessSummary {
  allMineCount: number;
  outstanding: number;
  listSpan: number;
}

/**
 * Personal readiness is only stated for the viewer themselves. Another
 * member's packed status is masked, so their plate may be described but can
 * never be totalled as "still to pack" here.
 */
export function personalReadinessLabel(
  summary: PersonalReadinessSummary,
  {
    isGroupTrip,
    isSelf,
    viewingName,
    packVerb,
    packedAdj,
  }: {
    isGroupTrip: boolean;
    isSelf: boolean;
    viewingName: string;
    packVerb: string;
    packedAdj: string;
  },
): string {
  const listSpan = `${summary.listSpan} list${summary.listSpan === 1 ? "" : "s"}`;

  if (!isGroupTrip) {
    if (summary.allMineCount === 0) return `Nothing to ${packVerb} yet.`;
    if (summary.outstanding === 0) {
      return `All ${summary.allMineCount} ${packedAdj} across ${listSpan}.`;
    }
    return `${summary.outstanding} of ${summary.allMineCount} still to pack across ${listSpan}`;
  }

  if (summary.allMineCount === 0) {
    return isSelf
      ? "Nothing on your plate yet."
      : `Nothing on ${viewingName}'s plate yet.`;
  }

  if (!isSelf) {
    return `${summary.allMineCount} thing${summary.allMineCount === 1 ? "" : "s"} on ${viewingName}'s plate across ${listSpan}`;
  }

  return summary.outstanding === 0
    ? `All ${summary.allMineCount} ${packedAdj} on your plate across ${listSpan}.`
    : `${summary.outstanding} of ${summary.allMineCount} still to pack on your plate across ${listSpan}`;
}
