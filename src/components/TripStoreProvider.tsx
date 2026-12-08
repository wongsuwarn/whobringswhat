"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  applyOptimisticTick,
  reconcileBroadcast,
  reconcileBroadcastMessage,
  reconcileTick,
  type BroadcastPayload,
  type SelfMember,
  type TickIntent,
  type TickRpcResult,
  type TripClientState,
} from "@/lib/store/trip-store";
import type { Thread } from "@/lib/messages";
import type { ListWithItems } from "@/types/models";
import { isOfflineQueueKind, pushOp, queuedOpFor } from "@/lib/offline-queue";
import { dinnerSnapshotFromBroadcast, type DinnerSnapshot } from "@/lib/dinner";
import { createClient } from "@/lib/supabase/client";
import { itemProgress } from "@/lib/items";

export type { TickIntent, SelfMember } from "@/lib/store/trip-store";

interface TripStoreValue {
  tripId: string;
  lists: ListWithItems[];
  threads: Map<string, Thread>;
  /**
   * False until this provider has actually mounted on the client. Guards
   * against the window between "React has run for the first time" and
   * "hydration finished attaching event handlers" — a tick during that
   * window must fall through to the plain POST, not silently no-op
   * (report §3.4's "the strong form of the progressive-enhancement claim").
   */
  ready: boolean;
  isQueued: (itemId: string, kind: TickIntent["kind"]) => boolean;
  /** Paints a guess immediately; returns the function that undoes it. */
  applyOptimistic: (intent: TickIntent, self: SelfMember | null) => () => void;
  /**
   * Fires the RPC and reconciles on success. Resolves (does not reject) for
   * the offline branch — queues the op and leaves the optimistic paint in
   * place, exactly today's `OfflineTickForm` behavior, just folded into one
   * dispatch path (report §1.4). Rejects only on a genuine server refusal,
   * which is what `EnhancedForm` catches to roll back and fall through to
   * the real POST.
   */
  dispatch: (intent: TickIntent, self: SelfMember | null) => Promise<void>;
  dinner: DinnerSnapshot | null;
}

const TripStoreContext = createContext<TripStoreValue | null>(null);

/**
 * Hydrates the trip's coordination state (see `trip-store.ts`) from the
 * server-rendered bundle into a client context, and owns the optimistic
 * write path for Tier-1 controls (report §3.3/§3.4, captain decision
 * `tier2-reconciliation.md`). Mounted in `trips/[tripId]/layout.tsx`, which
 * sits above both the `(tabs)` group and `lists/[listId]`.
 */
export function TripStoreProvider({
  initial,
  children,
}: {
  initial: TripClientState;
  children: React.ReactNode;
}) {
  const [lists, setLists] = useState(initial.lists);
  const [threads, setThreads] = useState(initial.threads);
  const [dinner, setDinner] = useState(initial.dinner ?? null);

  // `initial` is a fresh object on every real server render (a navigation
  // or a full refresh); a client-side pushState (the sidebar open
  // mechanism) never re-renders the server tree, so this reference stays
  // stable across a sheet opening and closing — which is what lets
  // optimistic state survive opening/closing the sheet. On an actual
  // navigation, server truth wins outright. Reset during render (React's
  // documented "adjusting state when a prop changes" pattern) rather than
  // in an effect, so it happens before paint instead of one render behind.
  const [prevInitial, setPrevInitial] = useState(initial);
  if (initial !== prevInitial) {
    setPrevInitial(initial);
    setLists(initial.lists);
    setThreads(initial.threads);
    setDinner(initial.dinner ?? null);
  }

  // False until this provider has actually mounted on the client — the
  // window between "React ran for the first time" and "hydration finished
  // attaching event handlers". `useSyncExternalStore` (rather than a
  // `useEffect` + `setState`) is the documented way to read this without
  // a hydration mismatch: the server snapshot is `false`, the client
  // snapshot is `true`, and React reconciles the difference itself.
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  // Bumps on any queue change so `isQueued` (read fresh from localStorage
  // on every call, via `queuedOpFor` — no second copy of "pending") causes
  // a re-render. `offline-queue.ts` is the single source of truth; this is
  // just what makes reading it reactive.
  const [, bumpQueueTick] = useReducer((c: number) => c + 1, 0);
  useEffect(() => {
    window.addEventListener("wpt-queued", bumpQueueTick);
    window.addEventListener("wpt-drained", bumpQueueTick);
    return () => {
      window.removeEventListener("wpt-queued", bumpQueueTick);
      window.removeEventListener("wpt-drained", bumpQueueTick);
    };
  }, []);

  // Folds `OfflineProvider`'s drain back into this store — the "offline"
  // branch of dispatch, generalized (report §1.4). `OfflineProvider` can't
  // reach this context (it's mounted above any trip), so it broadcasts each
  // applied op's RPC result instead; this is where it lands.
  useEffect(() => {
    function onApplied(e: Event) {
      const { op, result } = (e as CustomEvent).detail as {
        op: TickIntent;
        result: TickRpcResult;
      };
      setLists((cur) => reconcileTick(cur, op, result, null));
    }
    window.addEventListener("wpt-op-applied", onApplied);
    return () => window.removeEventListener("wpt-op-applied", onApplied);
  }, []);

  // Mutation ids this client itself dispatched recently (report §3.3's echo
  // dedup) — a Map, not a Set, so a periodic sweep can evict entries older
  // than the window instead of growing forever across a long-lived tab. A
  // ref rather than state: recording one is not something a render needs to
  // react to, only something the broadcast handler below needs to read.
  const recentMutationIds = useRef<Map<string, number>>(new Map());
  const rememberMutationId = useCallback((id: string) => {
    const now = Date.now();
    const cutoff = now - 30_000;
    for (const [k, t] of recentMutationIds.current) {
      if (t < cutoff) recentMutationIds.current.delete(k);
    }
    recentMutationIds.current.set(id, now);
  }, []);

  // One channel per topic this viewer can legitimately read from — the
  // trip-wide topic always, plus their own `member:<id>` topic (the one a
  // personal list's mutations broadcast to, migration 0077) when they are a
  // trip member. Subscribing to any other member's topic would raise
  // CHANNEL_ERROR at the database (0077's RLS policy), which is the
  // authorization boundary itself, not a client-side guess at one.
  useEffect(() => {
    const supabase = createClient();
    const topics = [`trip:${initial.tripId}`];
    if (initial.selfMemberId) topics.push(`member:${initial.selfMemberId}`);

    const channels = topics.map((topic) => {
      const channel = supabase.channel(topic, { config: { private: true } });
      channel.on("broadcast", { event: "mutation" }, ({ payload }) => {
        const message = payload as BroadcastPayload;
        if (message.mutation_id && recentMutationIds.current.has(message.mutation_id)) {
          // Our own write, already reconciled from the RPC's own response —
          // applying the echo too would be redundant, not wrong, but
          // skipping it is what report §3.3 calls "no flicker".
          return;
        }
        if (message.op === "post_message" && message.message) {
          setThreads((cur) =>
            reconcileBroadcastMessage(cur, message.message!, initial.selfMemberId),
          );
          return;
        }
        if (message.op === "dinner_state") {
          const next = dinnerSnapshotFromBroadcast(message.dinner);
          if (next) {
            // Needs are not in the broadcast. Keep the ones RLS already
            // showed, then replace them from a fresh dietary_tags read.
            setDinner((cur) => (cur ? { ...next, needs: cur.needs } : next));
            void supabase
              .from("dietary_tags")
              .select("trip_member_id, tag, trip_members!inner(trip_id)")
              .eq("trip_members.trip_id", initial.tripId)
              .then(({ data, error }) => {
                if (error || !data) return;
                const needs = data.flatMap((row) => {
                  const memberId = row.trip_member_id;
                  const tag = row.tag;
                  if (!memberId || !tag) return [];
                  return [{ memberId, tag }];
                });
                setDinner((cur) => (cur ? { ...cur, needs } : cur));
              });
          }
          return;
        }
        setLists((cur) => reconcileBroadcast(cur, message));
      });
      channel.subscribe();
      return channel;
    });

    return () => {
      channels.forEach((channel) => supabase.removeChannel(channel));
    };
  }, [initial.tripId, initial.selfMemberId]);

  const isQueued = useCallback(
    (itemId: string, kind: TickIntent["kind"]) =>
      // Only "status"/"charge" are wired into the offline outbox
      // (`PendingOp`) — every other kind below simply isn't queueable
      // offline yet (a deliberate, documented gap, not an oversight).
      isOfflineQueueKind(kind) && queuedOpFor(kind, itemId) !== undefined,
    [],
  );

  const applyOptimistic = useCallback(
    (intent: TickIntent, self: SelfMember | null) => {
      const prev = lists;
      setLists(applyOptimisticTick(prev, intent, self));
      return () => setLists(prev);
    },
    [lists],
  );

  // Read fresh at dispatch time (not via a stale closure) — `category`'s RPC
  // needs the item's other fields (name/quantity_needed/notes/borrowed_from)
  // alongside the new category, the same "read the row, write it back" shape
  // `setItemCategoryAction` already uses server-side.
  const findItem = useCallback(
    (itemId: string) => {
      for (const list of lists) {
        const item = list.items.find((it) => it.id === itemId);
        if (item) return item;
      }
      return null;
    },
    [lists],
  );

  const dispatch = useCallback(
    async (intent: TickIntent, self: SelfMember | null) => {
      if (
        (intent.kind === "status" || intent.kind === "charge") &&
        typeof navigator !== "undefined" &&
        !navigator.onLine
      ) {
        pushOp(intent);
        window.dispatchEvent(new Event("wpt-queued"));
        return;
      }
      try {
        const supabase = createClient();
        const mutationId = crypto.randomUUID();
        // Recorded before the RPC resolves, not after — the broadcast echo
        // can arrive before this call's own response does (report §2.6:
        // ~24ms broadcast vs ~43ms RPC round trip), so the dedup set has to
        // already know about it by then.
        rememberMutationId(mutationId);

        let data: TickRpcResult | null;
        let error: unknown;

        switch (intent.kind) {
          case "status": {
            ({ data, error } = await supabase.rpc("set_item_status", {
              p_item_id: intent.itemId,
              p_status: intent.value,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "charge": {
            ({ data, error } = await supabase.rpc("set_charge_state", {
              p_item_id: intent.itemId,
              p_state: intent.value || null,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "for_member": {
            ({ data, error } = await supabase.rpc("set_item_for", {
              p_item_id: intent.itemId,
              p_member_id: intent.value || null,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "category": {
            const current = findItem(intent.itemId);
            const category =
              current?.category === intent.value ? null : intent.value || null;
            ({ data, error } = await supabase.rpc("update_item", {
              p_item_id: intent.itemId,
              p_name: current?.name ?? "",
              p_category: category,
              // `?? null`, not `?? 1` — an unset quantity must round-trip as
              // unset. `p_unset_quantity` defaults false, so a null here just
              // means "leave it as whatever it already is" (same as every
              // other read-modify-write control below).
              p_quantity_needed: current?.quantity_needed ?? null,
              p_notes: current?.notes ?? null,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "quantity": {
            const current = findItem(intent.itemId);
            // update_item has no floor check of its own (report §7.2) — the
            // stepper's own disabled state is the primary guard, this is
            // defense in depth against a stale/race client-side value.
            const floor = current ? Math.max(1, itemProgress(current).committed) : 1;
            const requested = Number.parseInt(intent.value, 10);
            const quantity = Math.max(
              Number.isFinite(requested) ? requested : floor,
              floor,
            );
            ({ data, error } = await supabase.rpc("update_item", {
              p_item_id: intent.itemId,
              p_name: current?.name ?? "",
              p_category: current?.category ?? null,
              p_quantity_needed: quantity,
              p_notes: current?.notes ?? null,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "quantity_delta": {
            // adjust_item_quantity_needed (0109) applies this delta and
            // re-derives the floor server-side, inside a single UPDATE —
            // never compute the next absolute value client-side here, or
            // two concurrent +1s can silently collapse into one (the
            // data-loss bug this RPC exists to fix).
            ({ data, error } = await supabase.rpc("adjust_item_quantity_needed", {
              p_item_id: intent.itemId,
              p_delta: intent.delta,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "quantity_unset": {
            const current = findItem(intent.itemId);
            ({ data, error } = await supabase.rpc("update_item", {
              p_item_id: intent.itemId,
              p_name: current?.name ?? "",
              p_category: current?.category ?? null,
              p_quantity_needed: null,
              p_notes: current?.notes ?? null,
              p_unset_quantity: true,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "pack_last": {
            ({ data, error } = await supabase.rpc("set_pack_last", {
              p_item_id: intent.itemId,
              p_value: intent.value === "true",
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "to_buy": {
            ({ data, error } = await supabase.rpc("set_item_to_buy", {
              p_item_id: intent.itemId,
              p_value: intent.value === "true",
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "is_gear": {
            // Predates the Tier-1 jsonb rollout (0045) — no p_mutation_id
            // param, and returns the bare `items` row.
            ({ data, error } = await supabase.rpc("set_item_gear", {
              p_item_id: intent.itemId,
              p_value: intent.value === "true",
            }));
            break;
          }
          case "dietary_tags": {
            ({ data, error } = await supabase.rpc("set_item_dietary_tags", {
              p_item_id: intent.itemId,
              p_tags: intent.value === "" ? [] : intent.value.split(","),
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "claim_quantity": {
            // Predates the Tier-1 jsonb rollout (0008) — no p_mutation_id
            // param, and returns the bare `item_claims` row.
            ({ data, error } = await supabase.rpc("set_claim_quantity", {
              p_claim_id: intent.claimId,
              p_quantity: Number.parseInt(intent.value, 10),
            }));
            break;
          }
          case "unclaim": {
            ({ data, error } = await supabase.rpc("unclaim_item", {
              p_claim_id: intent.claimId,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "claim": {
            ({ data, error } = await supabase.rpc("claim_item", {
              p_item_id: intent.itemId,
              p_quantity: intent.quantity,
              p_kind: intent.claimKind,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "accept_offer": {
            ({ data, error } = await supabase.rpc("accept_offer", {
              p_claim_id: intent.claimId,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "convert_claim": {
            ({ data, error } = await supabase.rpc("convert_claim_kind", {
              p_claim_id: intent.claimId,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "confirm_provisional": {
            ({ data, error } = await supabase.rpc("confirm_provisional_claim", {
              p_claim_id: intent.claimId,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "assign": {
            ({ data, error } = await supabase.rpc("claim_item", {
              p_item_id: intent.itemId,
              p_quantity: 1,
              p_kind: "assigned",
              p_member_id: intent.memberId,
              p_mutation_id: mutationId,
            }));
            break;
          }
          case "course":
          case "arrival": {
            const current = findItem(intent.itemId);
            ({ data, error } = await supabase.rpc("update_item", {
              p_item_id: intent.itemId,
              p_name: current?.name ?? "",
              p_category: current?.category ?? null,
              p_quantity_needed: current?.quantity_needed ?? null,
              p_notes: current?.notes ?? null,
              p_mutation_id: mutationId,
              ...(intent.kind === "course"
                ? { p_course: intent.value }
                : { p_arrival_state: intent.value }),
            }));
            break;
          }
          default: {
            const exhaustive: never = intent;
            throw new Error(`Unhandled tick intent: ${JSON.stringify(exhaustive)}`);
          }
        }

        if (error) throw error;
        if (data == null) return;
        const resolvedData = data;
        setLists((cur) => reconcileTick(cur, intent, resolvedData, self));
      } catch (err) {
        if (
          (intent.kind === "status" || intent.kind === "charge") &&
          typeof navigator !== "undefined" &&
          !navigator.onLine
        ) {
          pushOp(intent);
          window.dispatchEvent(new Event("wpt-queued"));
          return;
        }
        throw err;
      }
    },
    [rememberMutationId, findItem],
  );

  const value: TripStoreValue = {
    tripId: initial.tripId,
    lists,
    threads,
    ready,
    isQueued,
    applyOptimistic,
    dispatch,
    dinner,
  };

  return (
    <TripStoreContext.Provider value={value}>
      {children}
    </TripStoreContext.Provider>
  );
}

export function useTripStore(): TripStoreValue {
  const store = useContext(TripStoreContext);
  if (!store) {
    throw new Error("useTripStore must be used within a TripStoreProvider");
  }
  return store;
}
