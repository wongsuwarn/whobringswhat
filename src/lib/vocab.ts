import type { TripKind } from "@/types/models";

/**
 * The one place the product's nouns and verbs bend for events.
 *
 * A trip and an event are the same machinery underneath — households, coverage,
 * a meal rota — so the UI stays identical and only the *words* change. Every
 * screen pulls its wording from here rather than hardcoding "trip"/"pack", which
 * is how "event" reaches the whole app without renaming a single table, route or
 * type. (The DB entity stays "trip" for good; see 0028.)
 *
 * Pure and dependency-free so it works in both server and client components.
 * Vocabulary keys off `kind` only — never off the date shape. A day hike is a
 * single-day *trip* and must still say "trip"; single-day-ness governs layout
 * collapse elsewhere, not words.
 */
export interface Vocab {
  /** "trip" | "event" */
  noun: string;
  /** "trips" | "events" */
  nounPlural: string;
  /** "Trip" | "Event" */
  Noun: string;
  /** "Trips" | "Events" */
  NounPlural: string;
  /** Imperative: "pack" | "bring". */
  packVerb: string;
  /** Past participle for progress copy: "packed" for both trip and event —
   * "brought" implied the item was already at the venue, which isn't true
   * of the app's tick action (it can happen before the event, too). */
  packedAdj: string;
  /** Capitalised past participle, for a button or the start of a line. */
  PackedAdj: string;
  /** The greeting verb before a countdown: "leaves" | "starts". */
  startVerb: string;
  /** The wrap-up "do it again" call to action. */
  cloneCta: string;
  /** The create button. */
  newCta: string;
}

const TRIP: Vocab = {
  noun: "trip",
  nounPlural: "trips",
  Noun: "Trip",
  NounPlural: "Trips",
  packVerb: "pack",
  packedAdj: "packed",
  PackedAdj: "Packed",
  startVerb: "leaves",
  cloneCta: "Start next trip from this one",
  newCta: "New trip",
};

const EVENT: Vocab = {
  noun: "event",
  nounPlural: "events",
  Noun: "Event",
  NounPlural: "Events",
  packVerb: "bring",
  packedAdj: "packed",
  PackedAdj: "Packed",
  startVerb: "starts",
  cloneCta: "Do it again",
  newCta: "New event",
};

/** A dinner keeps `kind = 'trip'` in the database (0122); only its words change. */
const DINNER: Vocab = {
  noun: "dinner",
  nounPlural: "dinners",
  Noun: "Dinner",
  NounPlural: "Dinners",
  packVerb: "bring",
  packedAdj: "packed",
  PackedAdj: "Packed",
  startVerb: "starts",
  cloneCta: "Do it again",
  newCta: "New dinner",
};

export function vocab(kind: TripKind = "trip", isDinner = false): Vocab {
  if (isDinner) return DINNER;
  return kind === "event" ? EVENT : TRIP;
}

/**
 * The word for a mixed list of both kinds — the home dashboard and landing.
 * Deliberately literal ("Trips & Events"), the AGENTS.md-honest choice: it
 * promises exactly what's there and nothing more.
 */
export const UMBRELLA_NOUN = "Trips & Events";
