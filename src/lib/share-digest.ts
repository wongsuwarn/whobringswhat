import type { GapWithList } from "@/lib/items";
import { itemProgress } from "@/lib/items";
import type { AskWithPeople } from "@/types/models";
import { joinTargetQuery } from "@/lib/join-target";

const MAX_GAP_LINES = 6;
const MAX_ASK_LINES_PER_DIRECTION = 4;

function gapLine(gap: GapWithList, siteOrigin: string, joinPath: string): string {
  const { committed, needed } = itemProgress(gap.item);
  // An unset-quantity gap only ever has zero commitments (itemHasGap: the
  // first one closes it), so there's no "need N more" to report — just that
  // nobody's on it yet, same phrase ItemRow's own gap-dot tooltip uses.
  const coverage =
    needed === null
      ? "nobody's said they'll bring this yet"
      : committed === 0
        ? `need ${needed - committed}${needed > 1 ? ", none covered" : ""}`
        : `need ${needed - committed} more`;
  const url = `${siteOrigin}${joinPath}${joinTargetQuery({
    kind: "item",
    itemId: gap.item.id,
    listId: gap.list.id,
  })}`;
  return `· ${gap.item.name} — ${coverage} (${gap.list.name}) → ${url}`;
}

/**
 * An ask's title is free text a person typed themselves ("A spare cool
 * box", "sleeping bag", "room in the car") — it isn't reliably a bare noun,
 * so wrapping it in a constructed sentence ("Anyone got A spare cool
 * box?") reads wrong as often as it reads right. The asks board itself
 * never does this either: it shows the title verbatim under a directional
 * heading ("Anyone got…?" / "Spare going"). This mirrors that exactly.
 */
function askLine(ask: AskWithPeople, siteOrigin: string, joinPath: string): string {
  const url = `${siteOrigin}${joinPath}${joinTargetQuery({ kind: "ask", askId: ask.id })}`;
  const qty = ask.quantity && ask.quantity > 1 ? ` ×${ask.quantity}` : "";
  return `· ${ask.title}${qty} → ${url}`;
}

function askGroup(
  heading: string,
  asks: AskWithPeople[],
  siteOrigin: string,
  joinPath: string,
): string | null {
  if (asks.length === 0) return null;
  const shown = asks.slice(0, MAX_ASK_LINES_PER_DIRECTION);
  const rest = asks.length - shown.length;
  return [
    heading,
    ...shown.map((a) => askLine(a, siteOrigin, joinPath)),
    ...(rest > 0 ? [`+${rest} more`] : []),
  ].join("\n");
}

/**
 * A plain-text, WhatsApp/iMessage-ready digest of a trip's open coverage
 * gaps and asks-board asks — one deep link per line (through the join
 * flow, straight to the specific item or ask) rather than a single shared
 * link at the bottom, so a recipient lands somewhere concrete. Caps each
 * section rather than listing everything, but always says what's not
 * shown — a silent truncation would read as "that's everything" when it
 * isn't.
 */
export function buildShareDigest(params: {
  tripName: string;
  gaps: GapWithList[];
  openAsks: AskWithPeople[];
  siteOrigin: string;
  joinPath: string;
}): string {
  const { tripName, gaps, openAsks, siteOrigin, joinPath } = params;

  const sections: string[] = [`Still needed for ${tripName}:`];

  if (gaps.length > 0) {
    const shown = gaps.slice(0, MAX_GAP_LINES);
    const rest = gaps.length - shown.length;
    sections.push(
      [
        "Gaps",
        ...shown.map((g) => gapLine(g, siteOrigin, joinPath)),
        ...(rest > 0 ? [`+${rest} more gap${rest === 1 ? "" : "s"}`] : []),
      ].join("\n"),
    );
  }

  const wants = askGroup(
    "Anyone got…?",
    openAsks.filter((a) => a.direction === "want"),
    siteOrigin,
    joinPath,
  );
  const spares = askGroup(
    "Spare going",
    openAsks.filter((a) => a.direction === "spare"),
    siteOrigin,
    joinPath,
  );
  if (wants) sections.push(wants);
  if (spares) sections.push(spares);

  return sections.join("\n\n");
}
