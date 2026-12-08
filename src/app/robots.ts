import type { MetadataRoute } from "next";

/**
 * The public face is five pages; everything else is someone's trip. Trips
 * and the account page are auth-gated anyway, but invite links (/join/…)
 * and debrief cards (/debrief/…) are reachable by anyone holding one — a
 * crawler must never index a capability URL someone pasted somewhere public.
 *
 * "/join" without the slash, so it covers /join?code=… as well as
 * /join/<token> — a short code is a capability too, and a shorter one.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/trips/",
        "/join",
        "/guest",
        "/debrief/",
        "/account",
        "/gear",
        "/auth/",
        "/ops",
        "/landing-cta/",
      ],
    },
    sitemap: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/sitemap.xml`,
  };
}
