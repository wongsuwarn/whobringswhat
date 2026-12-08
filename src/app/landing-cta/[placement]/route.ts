import { createAdminClient } from "@/lib/supabase/admin";

const PLACEMENTS = new Set(["hero", "closing"]);

function signupRedirect() {
  return new Response(null, {
    status: 303,
    headers: {
      // A relative Location preserves whichever hostname the visitor used.
      Location: "/signup?next=%2Fdinners%2Fnew",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Count a landing CTA click without running anything in the visitor's browser
 * or retaining anything about the visitor. The RPC updates one of two fixed
 * aggregate numbers; this route reads no cookies, headers, or request metadata.
 * Counting is best-effort so an ops outage can never block account creation.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ placement: string }> },
) {
  const { placement } = await params;

  if (PLACEMENTS.has(placement)) {
    try {
      const admin = createAdminClient();
      const { error } = await admin.rpc("increment_landing_cta_click", {
        p_placement: placement,
      });
      if (error) {
        console.error("Could not increment landing CTA counter:", error.message);
      }
    } catch (error) {
      console.error(
        "Could not increment landing CTA counter:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  return signupRedirect();
}

/** Link checkers may issue HEAD requests; redirect them without counting. */
export function HEAD() {
  return signupRedirect();
}
