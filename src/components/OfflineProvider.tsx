"use client";

import { useEffect, useSyncExternalStore } from "react";
import { readQueue, replayQueue } from "@/lib/offline-queue";

/**
 * Mounted once in the root layout: registers the service worker, shows the
 * offline ribbon, and drains the tick queue whenever signal comes back.
 * Connectivity and the queue are external stores; React just mirrors them.
 *
 * This provider sits above `TripStoreProvider` (which only mounts under
 * `/trips/[tripId]`) and deliberately knows nothing about the trip store —
 * it can't call `useTripStore()` and stay usable on every other page. Each
 * drained op's RPC result (migration 0075's full affected set) is broadcast
 * as a `wpt-op-applied` DOM event instead; a mounted `TripStoreProvider`
 * listens and folds it into its own state. No `router.refresh()` here
 * anymore — once the store is authoritative for in-view item state, a full
 * server re-render on drain would clobber optimistic state that hasn't
 * drained yet (report §1.4).
 */

const QUEUE_EVENTS = ["wpt-queued", "wpt-drained", "online"] as const;

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function subscribeQueue(cb: () => void) {
  for (const e of QUEUE_EVENTS) window.addEventListener(e, cb);
  return () => {
    for (const e of QUEUE_EVENTS) window.removeEventListener(e, cb);
  };
}

export function OfflineProvider() {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const pending = useSyncExternalStore(
    subscribeQueue,
    () => readQueue().length,
    () => 0,
  );

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // No SW, no offline reading — the app still works normally.
      });
    }
  }, []);

  useEffect(() => {
    const drain = async () => {
      await replayQueue((op, result) => {
        window.dispatchEvent(
          new CustomEvent("wpt-op-applied", { detail: { op, result } }),
        );
      });
      window.dispatchEvent(new Event("wpt-drained"));
    };
    window.addEventListener("online", drain);
    // Catch ops left over from a previous session.
    if (navigator.onLine && readQueue().length > 0) void drain();
    return () => window.removeEventListener("online", drain);
  }, []);

  if (online && pending === 0) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[60] bg-ink px-4 py-1.5 text-center text-[12.5px] font-medium text-white"
    >
      {!online
        ? pending > 0
          ? `Offline — ${pending} tick${pending === 1 ? "" : "s"} saved, will sync when you're back`
          : "Offline — you can keep reading and ticking"
        : `Syncing ${pending} saved tick${pending === 1 ? "" : "s"}…`}
    </div>
  );
}
