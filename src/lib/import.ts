import type { ImportRow } from "@/lib/data/trips";
import type { ItemStatus } from "@/types/models";

/**
 * Parses a pasted list into items.
 *
 * The shape people actually arrive with is a spreadsheet selection, which
 * lands on the clipboard tab-separated — so columns are split on tabs first,
 * and only a single-column paste falls back to "the whole line is the name".
 * Commas are never treated as separators: "Toys, ball, teddy etc" is one item,
 * and real lists are full of names like that.
 *
 * Columns are positional and all but the name are optional:
 *   name
 *   category  name
 *   category  name  status
 *   category  name  status  notes
 *
 * A single column of plain text (no tabs anywhere) is read as one name per
 * line, which is the other common case: a list typed into Notes.
 */

/** What people actually write in a spreadsheet's "packed?" column. */
const STATUS_WORDS: Record<string, ItemStatus | "pack_last" | "to_buy"> = {
  yes: "packed",
  y: "packed",
  packed: "packed",
  done: "packed",
  "✓": "packed",
  x: "packed",

  no: "unclaimed",
  n: "unclaimed",
  needed: "unclaimed",
  todo: "unclaimed",
  "to pack": "unclaimed",

  // Still needs buying — an orthogonal flag (0098/D1), not a status of its
  // own, same treatment as the pack_last words below.
  buy: "to_buy",
  "to buy": "to_buy",
  "need to buy": "to_buy",
  shop: "to_buy",

  "not needed": "not_needed",
  "n/a": "not_needed",
  na: "not_needed",
  skip: "not_needed",

  // The state a spreadsheet expresses as "tomorrow" / "last minute": it isn't
  // a status of its own here, it's the pack_last flag.
  tomorrow: "pack_last",
  "last minute": "pack_last",
  "last-minute": "pack_last",
  morning: "pack_last",
  "on the day": "pack_last",
};

export interface ParsedImport {
  rows: ImportRow[];
  /** Lines that were dropped, so the UI can be honest about it. */
  skipped: number;
  /** Distinct status words we didn't recognise, for a gentle warning. */
  unknownStatuses: string[];
}

export function parseImport(raw: string): ParsedImport {
  const lines = raw.split(/\r?\n/);
  const anyTabs = raw.includes("\t");

  const rows: ImportRow[] = [];
  const unknown = new Set<string>();
  let skipped = 0;

  for (const line of lines) {
    if (line.trim() === "") continue;

    const fields = anyTabs
      ? line.split("\t").map((f) => f.trim())
      : [line.trim()];

    let category: string | null = null;
    let name: string;
    let statusWord = "";
    let notes: string | null = null;

    if (fields.length === 1) {
      name = fields[0];
    } else {
      category = fields[0] || null;
      name = fields[1] ?? "";
      statusWord = (fields[2] ?? "").toLowerCase();
      notes = fields[3]?.trim() || null;
    }

    if (!name) {
      skipped += 1;
      continue;
    }

    let status: ItemStatus | undefined;
    let packLast = false;
    let toBuy = false;
    if (statusWord) {
      const mapped = STATUS_WORDS[statusWord];
      if (mapped === "pack_last") {
        packLast = true;
      } else if (mapped === "to_buy") {
        toBuy = true;
      } else if (mapped) {
        status = mapped;
      } else {
        unknown.add(fields[2]!.trim());
      }
    }

    rows.push({
      name,
      category,
      notes,
      status,
      pack_last: packLast,
      to_buy: toBuy,
    });
  }

  return { rows, skipped, unknownStatuses: [...unknown] };
}

/** Header rows are common in a paste; detect one so we can drop it. */
export function looksLikeHeader(row: ImportRow): boolean {
  const name = row.name.trim().toLowerCase();
  const category = (row.category ?? "").trim().toLowerCase();
  return (
    (name === "item" || name === "name" || name === "thing") &&
    (category === "" || category === "category" || category === "group")
  );
}
