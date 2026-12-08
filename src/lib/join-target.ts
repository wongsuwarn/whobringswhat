/**
 * Where a deep link through the join flow should land once someone's in —
 * a specific item's claim sheet, or a specific ask on the asks board,
 * rather than just the bare trip page. One shared vocabulary, used both
 * when a share digest builds its links and when the join flow threads a
 * target through login/signup/Google and back out the other side.
 */
export type JoinTarget =
  | { kind: "item"; itemId: string; listId: string }
  | { kind: "ask"; askId: string }
  | null;

/** The query string appended to a bare `/join/<token>` link. */
export function joinTargetQuery(target: JoinTarget): string {
  if (!target) return "";
  if (target.kind === "item") {
    return `?item=${target.itemId}&list=${target.listId}`;
  }
  return `?ask=${target.askId}`;
}

/**
 * The same params for a URL that already carries a query string — the code
 * entry point is `/join?code=AB321`, not a path segment, so its target params
 * have to join on with `&`. One function away from joinTargetQuery so the two
 * entry points can never disagree about what a target is.
 */
export function joinTargetSuffix(target: JoinTarget): string {
  return joinTargetQuery(target).replace(/^\?/, "&");
}

/**
 * Where a target lands once inside the trip — post-join, or already a
 * member re-clicking a link meant for someone else. The ask fragment
 * (`#ask-<id>`) does the browser's native scroll-to-element; the query
 * param is read server-side purely to add a highlight.
 */
export function targetTripPath(tripId: string, target: JoinTarget): string {
  if (!target) return `/trips/${tripId}`;
  if (target.kind === "item") {
    return `/trips/${tripId}/lists/${target.listId}?item=${target.itemId}`;
  }
  return `/trips/${tripId}/asks?ask=${target.askId}#ask-${target.askId}`;
}

/** Parses the raw `?item=&list=` / `?ask=` searchParams on /join/[token]. */
export function parseJoinTarget(sp: {
  item?: string;
  list?: string;
  ask?: string;
}): JoinTarget {
  if (sp.item && sp.list) return { kind: "item", itemId: sp.item, listId: sp.list };
  if (sp.ask) return { kind: "ask", askId: sp.ask };
  return null;
}
