import { type NextRequest } from "next/server";
import {
  REGION_COOKIE,
  REGION_COOKIE_MAX_AGE,
  regionFromChoice,
} from "@/lib/region-copy";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  const response = await updateSession(request);
  const path = request.nextUrl.pathname;
  if (path === "/" || path === "/how-it-works") {
    const chosen = regionFromChoice(request.nextUrl.searchParams.get("region"));
    if (chosen) {
      response.cookies.set(REGION_COOKIE, chosen, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: REGION_COOKIE_MAX_AGE,
      });
    }
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
