import { describe, expect, it } from "vitest";
import {
  snapshotRatioSeries,
  snapshotSeries,
  type OpsSnapshot,
} from "@/lib/ops/metrics";
import { snapshotMetricParams } from "@/lib/ops/snapshot";

function snapshot(overrides: Partial<OpsSnapshot> = {}): OpsSnapshot {
  return {
    captured_on: "2026-08-11",
    captured_at: "2026-08-11T00:00:00Z",
    db_bytes: 1,
    user_count: 1,
    active_30d_count: 1,
    trip_count: 1,
    demo_trip_count: 0,
    invite_join_count: 0,
    item_count: 1,
    claim_count: 1,
    message_count: 0,
    connections: null,
    platform_disk_used_bytes: null,
    platform_disk_total_bytes: null,
    platform_memory_used_bytes: null,
    platform_memory_total_bytes: null,
    platform_load1: null,
    ...overrides,
  };
}

describe("snapshotMetricParams", () => {
  it("maps the live ops and Prometheus gauges to the RPC parameters", () => {
    expect(
      snapshotMetricParams(
        { connections: 7 },
        {
          load1: 0.42,
          memUsedBytes: 400,
          memTotalBytes: 1000,
          diskUsedBytes: 3000,
          diskSizeBytes: 5000,
          swapUsedBytes: 0,
          swapTotalBytes: 100,
          oomKillCount: 0,
          numCpus: 2,
        },
      ),
    ).toEqual({
      p_connections: 7,
      p_platform_disk_used_bytes: 3000,
      p_platform_disk_total_bytes: 5000,
      p_platform_memory_used_bytes: 400,
      p_platform_memory_total_bytes: 1000,
      p_platform_load1: 0.42,
    });
  });

  it("passes nulls when a live source is unreachable", () => {
    expect(snapshotMetricParams(null, null)).toEqual({
      p_connections: null,
      p_platform_disk_used_bytes: null,
      p_platform_disk_total_bytes: null,
      p_platform_memory_used_bytes: null,
      p_platform_memory_total_bytes: null,
      p_platform_load1: null,
    });
  });
});

describe("snapshot trend series", () => {
  it("does not call one point or pre-migration null rows a trend", () => {
    expect(snapshotSeries([snapshot()], (row) => row.connections)).toBeNull();
    expect(
      snapshotSeries(
        [snapshot(), snapshot({ captured_on: "2026-08-12", connections: 4 })],
        (row) => row.connections,
      ),
    ).toBeNull();
  });

  it("returns the available values once two real points exist", () => {
    const rows = [
      snapshot(),
      snapshot({ captured_on: "2026-08-12", connections: 4 }),
      snapshot({ captured_on: "2026-08-13", connections: 6 }),
    ];
    expect(snapshotSeries(rows, (row) => row.connections)).toEqual([4, 6]);
  });

  it("builds capacity ratios null-safely and ignores invalid totals", () => {
    const rows = [
      snapshot({
        platform_disk_used_bytes: 20,
        platform_disk_total_bytes: 100,
      }),
      snapshot({
        captured_on: "2026-08-12",
        platform_disk_used_bytes: 30,
        platform_disk_total_bytes: 0,
      }),
      snapshot({
        captured_on: "2026-08-13",
        platform_disk_used_bytes: 40,
        platform_disk_total_bytes: 100,
      }),
    ];
    expect(
      snapshotRatioSeries(
        rows,
        (row) => row.platform_disk_used_bytes,
        (row) => row.platform_disk_total_bytes,
      ),
    ).toEqual([0.2, 0.4]);
  });
});
