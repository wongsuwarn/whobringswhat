import type { OpsMetrics } from "@/lib/ops/metrics";
import type { PlatformMetrics } from "@/lib/ops/prometheus";

/**
 * The external gauge values passed into record_ops_snapshot. The RPC owns
 * database counts; this adapter owns the point-in-time values fetched by the
 * cron route. Nulls preserve the daily snapshot when either live source is
 * temporarily unreachable.
 */
export function snapshotMetricParams(
  metrics: Pick<OpsMetrics, "connections"> | null,
  platform: PlatformMetrics | null,
) {
  return {
    p_connections: metrics?.connections ?? null,
    p_platform_disk_used_bytes: platform?.diskUsedBytes ?? null,
    p_platform_disk_total_bytes: platform?.diskSizeBytes ?? null,
    p_platform_memory_used_bytes: platform?.memUsedBytes ?? null,
    p_platform_memory_total_bytes: platform?.memTotalBytes ?? null,
    p_platform_load1: platform?.load1 ?? null,
  };
}
