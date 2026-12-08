import { describe, expect, it } from "vitest";
import { OFFLINE_QUEUE_KINDS, isOfflineQueueKind } from "@/lib/offline-queue";

describe("offline queue", () => {
  it("replays only status and charge, never a dinner field", () => {
    expect([...OFFLINE_QUEUE_KINDS]).toEqual(["status", "charge"]);
    expect(isOfflineQueueKind("status")).toBe(true);
    expect(isOfflineQueueKind("charge")).toBe(true);
    expect(isOfflineQueueKind("course")).toBe(false);
    expect(isOfflineQueueKind("arrival")).toBe(false);
    expect(isOfflineQueueKind("dietary_tags")).toBe(false);
  });
});
