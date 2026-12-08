import { createAdminClient } from "@/lib/supabase/admin";
import { EXCLUDED_TEST_EMAILS } from "@/lib/ops/test-accounts";
import { getOpsMetrics } from "@/lib/ops/metrics";
import { getPlatformMetrics } from "@/lib/ops/prometheus";
import { snapshotMetricParams } from "@/lib/ops/snapshot";

/**
 * Daily metrics snapshot, hit by the Vercel cron in vercel.json. Vercel
 * sends `Authorization: Bearer $CRON_SECRET` on cron invocations by itself
 * once that env var exists; anyone without the secret gets the same 404 a
 * wrong URL would (the invisible-door treatment /ops itself uses).
 *
 * This daily call is also the free-tier keep-alive: Supabase pauses a
 * project after ~a week without API activity, and this guarantees the gap
 * never opens. Don't "optimise" the cron away.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Not found", { status: 404 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return Response.json({ ok: false, error: "service key missing" }, { status: 503 });
  }

  // Prometheus is outside Postgres, so the service-role cron supplies the
  // point-in-time platform gauges. A scrape failure records nulls rather than
  // losing the day's database/count snapshot (historical gaps cannot be
  // reconstructed later). Connections come from the same live ops read the
  // page uses, so their meaning stays identical across the gauge and trend.
  const [metrics, platform] = await Promise.all([
    getOpsMetrics(),
    getPlatformMetrics(),
  ]);

  const { error } = await admin.rpc("record_ops_snapshot", {
    p_founder_email: process.env.FOUNDER_EMAIL ?? null,
    p_excluded_emails: EXCLUDED_TEST_EMAILS,
    ...snapshotMetricParams(metrics, platform),
  });
  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }
  return Response.json({ ok: true });
}
