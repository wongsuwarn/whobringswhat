import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

/**
 * Where Supabase's email links land. Two shapes, depending on project
 * configuration:
 *
 *  - default template: /auth/v1/verify consumes the token and redirects here
 *    with ?code=…, which we exchange for a session (works when the link is
 *    opened in the same browser that signed up — PKCE is same-client);
 *  - token_hash template (Supabase's recommended setup for SSR apps):
 *    ?token_hash=…&type=… arrives here directly and verifyOtp works from any
 *    browser or device.
 *
 * Either way the journey resumes at ?next= (app-relative only) — for a join
 * link, that's back to /join/<token> to claim a name.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const nextRaw = url.searchParams.get("next") ?? "/";
  const next =
    nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/";

  const supabase = await createClient();

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }

  const params = new URLSearchParams({
    error:
      "That confirmation link didn't work — it may have expired. Try logging in, or sign up again.",
  });
  if (next !== "/") params.set("next", next);
  return NextResponse.redirect(new URL(`/login?${params}`, url.origin));
}
