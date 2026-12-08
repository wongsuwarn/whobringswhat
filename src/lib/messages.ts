import type { MessageWithAuthor, ThreadRead } from "@/types/models";

/**
 * The thread-key sentinel for a message about the trip itself rather than
 * anything on it. Mirrors the `coalesce(..., 'trip')` in 0066's generated
 * column — a uuid's text form can never collide with it.
 */
export const TRIP_THREAD_KEY = "trip";

export interface Thread {
  key: string;
  /** Oldest first — a conversation reads downward. */
  messages: MessageWithAuthor[];
  /** Posted since you last opened this thread, by somebody other than you. */
  unread: number;
}

const EMPTY: Thread = { key: "", messages: [], unread: 0 };

/**
 * Group every message on the trip into its thread, and work out what the
 * viewer hasn't seen.
 *
 * Unread deliberately never counts your own messages — the same rule the asks
 * badge follows, where counting your own open asks would just badge your own
 * voice back at you. A thread you've never opened counts everything in it,
 * which is what makes a first message visible at all.
 */
export function buildThreads(
  messages: MessageWithAuthor[],
  reads: ThreadRead[],
  myMemberId: string | null,
): Map<string, Thread> {
  const seenAt = new Map(reads.map((r) => [r.thread_key, r.last_seen_at]));
  const threads = new Map<string, Thread>();

  for (const message of messages) {
    let thread = threads.get(message.thread_key);
    if (!thread) {
      thread = { key: message.thread_key, messages: [], unread: 0 };
      threads.set(message.thread_key, thread);
    }
    thread.messages.push(message);

    if (message.author_member_id === myMemberId) continue;
    const last = seenAt.get(message.thread_key);
    if (!last || message.created_at > last) thread.unread += 1;
  }

  return threads;
}

/**
 * The same thread with nothing unread in it — for the one you're looking at.
 * Its last-seen mark was written on the way through this render, so the count
 * fetched moments earlier is already out of date.
 */
export function asRead(thread: Thread): Thread {
  return thread.unread === 0 ? thread : { ...thread, unread: 0 };
}

/** A thread that may not exist yet reads as an empty one, never undefined. */
export function threadFor(
  threads: Map<string, Thread>,
  key: string | null | undefined,
): Thread {
  if (!key) return EMPTY;
  return threads.get(key) ?? { ...EMPTY, key };
}

/** Total unread across a set of threads — how a tab badge is built. */
export function unreadAcross(
  threads: Map<string, Thread>,
  keys: Iterable<string>,
): number {
  let total = 0;
  for (const key of keys) total += threads.get(key)?.unread ?? 0;
  return total;
}

/** Which tab owns the thing a thread hangs off. */
export type ThreadTab = "lists" | "meals" | "asks";

export interface UnreadThread {
  key: string;
  tab: ThreadTab;
  unread: number;
}

/**
 * Every thread with something unread in it, tagged with the tab that owns the
 * thing being talked about — items and trip-wide talk on Lists, meals on
 * Meals, asks on Asks. A badge then lands on the tab you'd actually go to,
 * rather than on a separate inbox nobody has a habit of opening.
 *
 * Classified from each message's own anchor columns rather than by matching
 * keys against lists of ids, so this doesn't need the meals or asks rows
 * themselves — only which column each message is anchored on.
 */
export function unreadThreads(threads: Map<string, Thread>): UnreadThread[] {
  const out: UnreadThread[] = [];
  for (const thread of threads.values()) {
    if (thread.unread === 0) continue;
    const first = thread.messages[0];
    if (!first) continue;
    const tab: ThreadTab = first.meal_id
      ? "meals"
      : first.ask_id
        ? "asks"
        : "lists";
    out.push({ key: thread.key, tab, unread: thread.unread });
  }
  return out;
}

/** Sum of the unread that belongs on one tab. */
export function unreadForTab(unread: UnreadThread[], tab: ThreadTab): number {
  return unread.reduce((n, t) => (t.tab === tab ? n + t.unread : n), 0);
}

/**
 * Several threads read as one — every conversation happening inside a list,
 * shown on the list's own row. A roll-up, never something you can post into:
 * a list isn't a thing you can be talking *about*.
 */
export function aggregateThreads(
  threads: Map<string, Thread>,
  keys: Iterable<string>,
): Thread {
  const rolled: Thread = { key: "", messages: [], unread: 0 };
  for (const key of keys) {
    const thread = threads.get(key);
    if (!thread) continue;
    rolled.messages.push(...thread.messages);
    rolled.unread += thread.unread;
  }
  return rolled;
}
