import { createAdminClient } from "@/lib/supabase/admin";
import { EXCLUDED_TEST_EMAILS } from "@/lib/ops/test-accounts";

/**
 * Server-only reads for the founder's /ops page. They go through the
 * service-role client because the numbers span every user's data — RLS
 * would (correctly) hide most of it from any one person's JWT. This module
 * only reads; the snapshot cron and landing CTA redirect own their narrow
 * aggregate-write RPC calls.
 *
 * Everything degrades to null when SUPABASE_SERVICE_ROLE_KEY isn't set —
 * the local-dev default — so the page renders with labelled placeholders
 * instead of erroring, same as account deletion does.
 */

/** Shape of the jsonb returned by ops_metrics() (migration 0068). */
export type OpsMetrics = {
  db_bytes: number;
  connections: number;
  max_connections: number;
  users_total: number;
  active_30d: number;
  excluded_test_accounts: number;
  last_activity_at: string | null;
  trips_real: number;
  trips_demo: number;
  invite_joins: number;
  /**
   * Real-vs-demo split (migration 0096), mirroring trips_real/trips_demo —
   * a row on a test-account-owned but non-demo trip counts in neither
   * bucket, same as trips_real/trips_demo themselves already accept.
   */
  lists_real: number;
  lists_demo: number;
  items_real: number;
  items_demo: number;
  claims_real: number;
  claims_demo: number;
  messages_real: number;
  messages_demo: number;
  asks_real: number;
  asks_demo: number;
  /** Unsplit: person_gear has no trip_id, only a person_key (0043). */
  gear: number;
  /** Eight weekly counts, oldest first, current week last. */
  weekly_signups: number[];
  weekly_trips: number[];
  weekly_joins: number[];
};

/**
 * Shape of the jsonb returned by ops_activation_funnel() (migration 0094).
 * Three stages only — "invite shared" is deliberately omitted, see the
 * migration header: nothing in this schema logs a copy-link click or an
 * invite-preview view, and no new tracking was added to create one.
 */
export type ActivationFunnel = {
  created: number;
  joined: number;
  gap_closed: number;
};

export type LandingCtaClicks = {
  hero: number;
  closing: number;
  total: number;
};

export type OpsSnapshot = {
  captured_on: string;
  captured_at: string;
  db_bytes: number;
  user_count: number;
  active_30d_count: number;
  trip_count: number;
  demo_trip_count: number;
  invite_join_count: number;
  item_count: number;
  claim_count: number;
  message_count: number;
  /** Point-in-time gauges added in 0121; older rows are null. */
  connections: number | null;
  platform_disk_used_bytes: number | null;
  platform_disk_total_bytes: number | null;
  platform_memory_used_bytes: number | null;
  platform_memory_total_bytes: number | null;
  platform_load1: number | null;
};

export async function getOpsMetrics(): Promise<OpsMetrics | null> {
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }
  const { data, error } = await admin.rpc("ops_metrics", {
    p_founder_email: process.env.FOUNDER_EMAIL ?? null,
    p_excluded_emails: EXCLUDED_TEST_EMAILS,
  });
  if (error || !data) return null;
  return data as OpsMetrics;
}

export async function getActivationFunnel(): Promise<ActivationFunnel | null> {
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }
  const { data, error } = await admin.rpc("ops_activation_funnel", {
    p_founder_email: process.env.FOUNDER_EMAIL ?? null,
    p_excluded_emails: EXCLUDED_TEST_EMAILS,
  });
  if (error || !data) return null;
  return data as ActivationFunnel;
}

/** Two aggregate landing CTA counters; no visitor-level rows exist. */
export async function getLandingCtaClicks(): Promise<LandingCtaClicks | null> {
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }
  const { data, error } = await admin.rpc("ops_landing_cta_metrics");
  if (error || !data) return null;
  return data as LandingCtaClicks;
}

/** Daily snapshots, oldest first, most recent `limit` days. */
export async function getSnapshots(limit = 60): Promise<OpsSnapshot[] | null> {
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }
  const { data, error } = await admin
    .from("metrics_snapshots")
    .select("*")
    .order("captured_on", { ascending: false })
    .limit(limit);
  if (error || !data) return null;
  return (data as OpsSnapshot[]).reverse();
}

/**
 * One nullable daily gauge series, omitting historical rows from before the
 * gauge existed. A one-point series is not a trend and deliberately returns
 * null so the UI cannot imply movement before it has evidence.
 */
export function snapshotSeries(
  snapshots: OpsSnapshot[] | null,
  pick: (snapshot: OpsSnapshot) => number | null | undefined,
): number[] | null {
  const values = (snapshots ?? [])
    .map(pick)
    .filter((value): value is number => value != null && Number.isFinite(value));
  return values.length >= 2 ? values : null;
}

/** Daily used/total fractions for capacity gauges with changing totals. */
export function snapshotRatioSeries(
  snapshots: OpsSnapshot[] | null,
  used: (snapshot: OpsSnapshot) => number | null | undefined,
  total: (snapshot: OpsSnapshot) => number | null | undefined,
): number[] | null {
  const values = (snapshots ?? []).flatMap((snapshot) => {
    const usedValue = used(snapshot);
    const totalValue = total(snapshot);
    return usedValue != null &&
      totalValue != null &&
      Number.isFinite(usedValue) &&
      Number.isFinite(totalValue) &&
      totalValue > 0
      ? [usedValue / totalValue]
      : [];
  });
  return values.length >= 2 ? values : null;
}

/** Whole days since an ISO timestamp; null in, null out. */
export function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));
}

/** "13.4 MB", "1.2 GB" — one decimal, matter-of-fact. */
export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1000) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/**
 * "N days at current rate" to a byte cap, from a trailing window of daily
 * db_bytes snapshots. Null when there isn't at least `minDays` of history to
 * trust the slope (same honesty rule the sparkline already uses for
 * `snapshots.length < 2`) or when the trend is flat/shrinking, since a
 * non-rising trend has no cap to project toward.
 */
export function daysToCap(
  snapshots: OpsSnapshot[] | null,
  currentBytes: number,
  capBytes: number,
  minDays = 14,
): number | null {
  if (!snapshots || snapshots.length < minDays) return null;
  const window = snapshots.slice(-minDays);
  const first = window[0];
  const last = window[window.length - 1];
  const elapsedDays =
    (new Date(last.captured_on).getTime() - new Date(first.captured_on).getTime()) /
    86_400_000;
  if (elapsedDays <= 0) return null;
  const dailyDelta = (last.db_bytes - first.db_bytes) / elapsedDays;
  if (dailyDelta <= 0) return null;
  const remaining = capBytes - currentBytes;
  if (remaining <= 0) return 0;
  return Math.round(remaining / dailyDelta);
}
