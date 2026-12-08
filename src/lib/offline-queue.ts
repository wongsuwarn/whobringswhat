"use client";

/**
 * The one offline write that matters: ticking things at the campsite. Ops
 * queue in localStorage while offline and replay through the same RPCs the
 * server actions use, as the same signed-in user, when signal returns.
 *
 * Client-side only — importing this from a server component will throw.
 *
 * `@/lib/supabase/client` is imported **dynamically, inside `replayQueue`**,
 * and deliberately so. `OfflineProvider` imports this module and is mounted
 * in the root layout, so a static top-level import put the whole supabase-js
 * browser client — auth, realtime and postgrest, 63 KB compressed / 241 KB
 * raw — into the first load of every page, including the signed-out landing
 * page, which has no client components of its own and will never make an
 * authenticated request. Nothing above this line needs it: reading, pushing
 * and collapsing the queue are pure `localStorage`. Only an actual replay
 * does, and by then the visitor is a signed-in user who has been offline.
 * Measured before/after in `docs/landing-redesign/implementation-report.md`.
 */

export type PendingOp =
  | { kind: "status"; itemId: string; value: string; label: string }
  | { kind: "charge"; itemId: string; value: string; label: string };

/** The only writes the offline queue may replay. Dinner fields are not here. */
export const OFFLINE_QUEUE_KINDS = ["status", "charge"] as const;

export function isOfflineQueueKind(
  kind: string,
): kind is (typeof OFFLINE_QUEUE_KINDS)[number] {
  return (OFFLINE_QUEUE_KINDS as readonly string[]).includes(kind);
}

const KEY = "wpt-offline-queue";

export function readQueue(): PendingOp[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PendingOp[]) : [];
  } catch {
    return [];
  }
}

/** Later ops on the same item supersede earlier ones — a tick then an untick
 *  offline should replay as just the untick. */
export function pushOp(op: PendingOp): void {
  const queue = readQueue().filter(
    (q) => !(q.kind === op.kind && q.itemId === op.itemId),
  );
  queue.push(op);
  window.localStorage.setItem(KEY, JSON.stringify(queue));
}

export function queuedOpFor(
  kind: PendingOp["kind"],
  itemId: string,
): PendingOp | undefined {
  return readQueue().find((q) => q.kind === kind && q.itemId === itemId);
}

/**
 * Replays everything, returns how many ops were applied. Ops that fail for a
 * non-network reason (e.g. the item was deleted mid-trip) are dropped rather
 * than wedging the queue forever; network failures keep the queue intact.
 *
 * `onApplied` fires with the RPC's return (migration 0075 — every Tier-1 RPC
 * now returns its full affected set) for each op that lands, so a mounted
 * trip store can fold the result into its own state instead of this module
 * knowing anything about the store (`TripStoreProvider` is the one place
 * that reconciles; `OfflineProvider`, which calls this, is mounted above any
 * trip and has no store to reconcile into).
 */
export async function replayQueue(
  onApplied?: (op: PendingOp, result: unknown) => void,
): Promise<number> {
  const queue = readQueue();
  if (queue.length === 0) return 0;

  const { createClient } = await import("@/lib/supabase/client");
  const supabase = createClient();
  const remaining: PendingOp[] = [];
  let applied = 0;

  for (const op of queue) {
    try {
      const { data, error } =
        op.kind === "status"
          ? await supabase.rpc("set_item_status", {
              p_item_id: op.itemId,
              p_status: op.value,
            })
          : await supabase.rpc("set_charge_state", {
              p_item_id: op.itemId,
              p_state: op.value || null,
            });
      if (error) {
        // Server said no (deleted item, revoked access) — drop it.
        applied += 0;
      } else {
        applied += 1;
        onApplied?.(op, data);
      }
    } catch {
      // Still offline or flaky — keep this op and everything after it.
      remaining.push(op);
    }
  }

  window.localStorage.setItem(KEY, JSON.stringify(remaining));
  return applied;
}
