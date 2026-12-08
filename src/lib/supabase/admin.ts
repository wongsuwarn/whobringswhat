import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * The service-role client, for the few things a cookie-authenticated client
 * can't do. Bypasses RLS entirely — server-side only, never send it or its
 * key to the browser. Sanctioned callers:
 *  - deleteAccountAction (src/app/account/actions.ts): deleting an auth
 *    identity itself needs the Admin API.
 *  - the founder's /ops page (src/lib/ops/metrics.ts): cross-user
 *    aggregates that RLS correctly hides from any one person's JWT. Reads
 *    only.
 *  - the daily snapshot cron (src/app/api/ops-snapshot/route.ts), which
 *    calls the record_ops_snapshot RPC.
 *  - the landing CTA redirect route: increments one of two aggregate-only
 *    counters, without retaining anything about the visitor.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY isn't set — see AGENTS.md's Migrations section for local setup.",
    );
  }
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
