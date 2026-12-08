import type { ItemWithClaims } from "@/types/models";
import { itemHasGap, shortDisplayName } from "@/lib/items";
import type { ResidueStats } from "@/lib/items";
import type { tripPhase } from "@/lib/dates";

/**
 * The one concrete sentence the "Next up" focal says out loud.
 *
 * The dashboard already knows *how much* is covered — the fraction, the bar,
 * the amber chip. What it never said is *what*: which thing somebody has
 * actually got, and which thing is still sitting there. That's the difference
 * between a status readout and a plan you recognise, and it costs no new
 * query — every fact here comes off the items `getTripLists` already fetched.
 *
 * Two rules the copy has to keep (AGENTS.md, "Marketing copy is descriptive"
 * and the coverage rule): it *describes* what's happened, never asks anyone to
 * do anything, and it never compares one packer with another. "Nadia's got the
 * tent" is a fact about the plan; "Nadia's brought more than you" would be a
 * leaderboard, and this must never grow into one.
 *
 * Pure, so it's unit-tested without a database or React.
 */

/** How many first names the who's-coming line reads out before "& N more". */
const MAX_NAMED_PEOPLE = 4;

/**
 * Names for prose, keyed by member id.
 *
 * The app's usual claimant label is `shortDisplayName` ("Nadia O."), which
 * exists so a column of chips down a list can't leave you guessing which
 * Nadia. These two dashboard surfaces are sentences, not columns, and
 * "Nadia O.'s got the tent" reads like a database row rather than something
 * a person said — so a plain first name wins here, and the disambiguating
 * form comes back only where it's actually needed: when two people on the
 * trip genuinely share one.
 *
 * Masked names ("N.", a hidden dependant) are single words and pass straight
 * through, same as they do in `shortDisplayName`.
 */
export function prosaicNames(
  members: { id: string; display_name: string }[],
): Map<string, string> {
  const firstOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;
  const seen = new Map<string, number>();
  for (const m of members) {
    const first = firstOf(m.display_name);
    seen.set(first, (seen.get(first) ?? 0) + 1);
  }
  return new Map(
    members.map((m) => {
      const first = firstOf(m.display_name);
      return [m.id, (seen.get(first) ?? 0) > 1 ? shortDisplayName(m.display_name) : first];
    }),
  );
}

/**
 * Who's coming, in words beside the avatars: "You, Nadia, Sophie, Callum &
 * 2 more". The cluster itself already holds every name behind a tap, so this
 * is the glanceable half — a first-time viewer shouldn't have to discover a
 * disclosure to find out who else is on the trip.
 *
 * Counts bodies, not packers: anyone on the trip is worth naming, dependants
 * included, the same question `gatheringFacts`' avatars already answer.
 * Names arrive already masked (`getTripMembers` reads through
 * `trip_members_visible`), so a hidden dependant's initial is what lands here.
 */
export function comingLine(
  members: { id: string; display_name: string }[],
  currentMemberId: string | null,
): string | null {
  if (members.length < 2) return null;
  const label = prosaicNames(members);
  const self = members.find((m) => m.id === currentMemberId);
  const others = members.filter((m) => m.id !== currentMemberId);
  const names = [
    ...(self ? ["You"] : []),
    ...others.map((m) => label.get(m.id) ?? m.display_name),
  ];
  const shown = names.slice(0, MAX_NAMED_PEOPLE);
  const extra = names.length - shown.length;
  return extra > 0 ? `${shown.join(", ")} & ${extra} more` : shown.join(", ");
}

/**
 * A sentence in pieces, so the page can tint the still-open half amber
 * without the copy being assembled twice in two places.
 */
export interface NarrativeSegment {
  text: string;
  /** The still-open half — rendered in the app's amber, same as `GapSignal`. */
  tone?: "gap";
}

/** How many named things a "grab on the way out" line will read out. */
const MAX_NAMED = 3;

/**
 * Item names are free text a member typed, so they arrive however they were
 * written ("Tent", "Camping stove", "BBQ"). Mid-sentence they read better
 * lowercased — but only where that's obviously a sentence-case capital, never
 * where the name is an initialism ("BBQ") or already mixed ("iPhone charger").
 */
function midSentence(name: string): string {
  if (isPossessive(name)) return name; // "Dad's tent" is already a name.
  const first = name[0];
  if (!first || first !== first.toUpperCase()) return name;
  const second = name[1];
  if (second && second === second.toUpperCase() && second !== second.toLowerCase()) {
    return name; // "BBQ", "USB cable" — an initialism, leave it be.
  }
  return first.toLowerCase() + name.slice(1);
}

/**
 * "Dad's tent", "Sophie's walking boots" — a name that already carries its
 * own determiner. Sticking the sentence's "the" in front of one produces
 * "the dad's tent", which fails the read-it-aloud bar the voice is held to,
 * so these keep their capital and lose the article.
 */
function isPossessive(name: string): boolean {
  return /['’]s$/i.test(name.trim().split(/\s+/)[0] ?? "");
}

/** The item as the subject of a sentence: "the tent", or "Dad's tent". */
function subject(name: string): string {
  return isPossessive(name) ? name : `the ${midSentence(name)}`;
}

/** "ice", "ice and salad", "ice, salad and the speaker". */
function readOut(names: string[]): string {
  const shown = names.slice(0, MAX_NAMED).map(midSentence);
  const extra = names.length - shown.length;
  // "and" only ever appears once — before the last thing named, or before
  // the count of what wasn't. "ice and salad and 1 more" reads as a stutter.
  if (extra > 0) return `${shown.join(", ")} and ${extra} more`;
  if (shown.length <= 1) return shown[0] ?? "";
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

/** Alphabetical, so the same list state always produces the same sentence. */
function byName(a: ItemWithClaims, b: ItemWithClaims): number {
  return a.name.localeCompare(b.name);
}

/**
 * The one thing somebody has definitively got: covered, and covered by
 * exactly one person other than the viewer. A split commitment ("need 4,
 * Sophie 2 + Callum 2") can't collapse into one name without picking a
 * winner, so it's skipped — the same rule `ItemRow`'s own single-committer
 * chip already follows.
 *
 * Most recently committed first, so the line moves as the plan does rather
 * than sitting on whatever happens to sort first.
 */
function pickCovered(
  items: ItemWithClaims[],
  currentMemberId: string | null,
  label: Map<string, string>,
): { item: string; who: string } | null {
  let best: { item: string; who: string; at: string } | null = null;
  for (const item of items) {
    if (item.status === "not_needed") continue;
    if (itemHasGap(item)) continue;
    const commitments = item.claims.filter(
      (c) => c.kind === "assigned" && !c.provisional,
    );
    const holders = new Set(commitments.map((c) => c.trip_member_id));
    if (holders.size !== 1) continue;
    const claim = commitments[0];
    if (claim.trip_member_id === currentMemberId) continue;
    const at = commitments.reduce(
      (latest, c) => (c.created_at > latest ? c.created_at : latest),
      commitments[0].created_at,
    );
    if (!best || at > best.at) {
      best = {
        item: item.name,
        who:
          label.get(claim.trip_member_id) ??
          shortDisplayName(claim.member.display_name),
        at,
      };
    }
  }
  return best ? { item: best.item, who: best.who } : null;
}

/** The one thing nobody has taken on at all. */
function pickOpen(items: ItemWithClaims[]): string | null {
  const open = items
    .filter(
      (i) =>
        i.status !== "not_needed" &&
        itemHasGap(i) &&
        !i.claims.some((c) => c.kind === "assigned" && !c.provisional),
    )
    .sort(byName);
  return open[0]?.name ?? null;
}

export interface FocalNarrativeInput {
  /** The same item set the coverage fraction is computed from — a personal
   *  list is already excluded on a group trip, and must stay excluded here:
   *  this sentence is about the shared plan. */
  items: ItemWithClaims[];
  /** Everyone on the trip, for prose names — see `prosaicNames`. */
  members: { id: string; display_name: string }[];
  phase: ReturnType<typeof tripPhase>;
  isGroupTrip: boolean;
  residue: ResidueStats;
  /** Null when the viewer somehow isn't a member (shouldn't happen). */
  currentMemberId: string | null;
}

/**
 * The focal's sentence for where the trip actually is on the calendar, or
 * null when there is nothing honest to say (in which case the page renders
 * no line at all rather than filler).
 *
 * Deliberately never repeats a fact the field already states elsewhere:
 * "nothing claimed yet" is `GapSignal`'s, the counts are the fraction's, and
 * "N of yours still to pack" stays its own separate line — one nudge about
 * your own bag is descriptive, two starts to nag.
 */
export function focalNarrative({
  items,
  members,
  phase,
  isGroupTrip,
  residue,
  currentMemberId,
}: FocalNarrativeInput): NarrativeSegment[] | null {
  const inPlay = items.filter((i) => i.status !== "not_needed");
  if (inPlay.length === 0) return null;

  // Departure morning. "Who's covered" has stopped being the live question —
  // what's left is the pile by the door, which is a solo fact as much as a
  // group one, so this branch isn't gated on group-ness.
  if (phase === "current") {
    if (residue.packLast > 0) {
      const names = inPlay
        .filter((i) => i.pack_last && i.status !== "packed")
        .sort(byName)
        .map((i) => i.name);
      return [{ text: `Grab on the way out: ${readOut(names)}.` }];
    }
    if (isGroupTrip && inPlay.every((i) => !itemHasGap(i))) {
      return [{ text: "Everything's covered — have a good one." }];
    }
    return null;
  }

  if (phase !== "upcoming" || !isGroupTrip) return null;

  // Exactly `GapSignal`'s own "nothing claimed yet" condition (its
  // `stats.gaps === stats.total`, since `itemHasGap` is false for a skipped
  // item). The field already says this once; saying it twice makes an
  // untouched plan look like a problem rather than a plan nobody's started.
  if (inPlay.every(itemHasGap)) return null;

  const open = pickOpen(inPlay);
  const covered = pickCovered(inPlay, currentMemberId, prosaicNames(members));
  if (!covered && !open) return null;

  // "the stove's still open" contracts; "Dad's tent's still open" doesn't,
  // so a name that owns its determiner takes the plain verb instead.
  const stillOpen = (name: string) =>
    isPossessive(name) ? `${name} is still open` : `${subject(name)}'s still open`;

  if (!open) {
    return [
      { text: `${covered!.who}'s got ${subject(covered!.item)}, and nothing's left open.` },
    ];
  }
  if (!covered) {
    const line = stillOpen(open);
    return [{ text: `${line[0].toUpperCase()}${line.slice(1)}.`, tone: "gap" }];
  }
  return [
    { text: `${covered.who}'s got ${subject(covered.item)}; ` },
    { text: stillOpen(open), tone: "gap" },
    { text: "." },
  ];
}
