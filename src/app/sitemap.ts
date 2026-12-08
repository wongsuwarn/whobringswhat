import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { listWebPublishedTemplateSlugs } from "@/lib/data/trips";

/**
 * The pages that exist for strangers: the four public pages, plus every
 * list an owner explicitly published to the web (see 0055 — a template
 * that's only public in-app has no slug and never appears here). Runs on a
 * bare anon client; if Supabase is briefly unreachable the static pages
 * alone go out rather than the route erroring.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const staticPages: MetadataRoute.Sitemap = [
    "/",
    "/how-it-works",
    "/trust",
    "/privacy",
    "/terms",
  ].map((path) => ({ url: `${base}${path}` }));

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );
    const published = await listWebPublishedTemplateSlugs(supabase);
    return [
      ...staticPages,
      ...published.map((t) => ({
        url: `${base}/lists/${t.slug}`,
        lastModified: t.published_to_web_at,
      })),
    ];
  } catch {
    return staticPages;
  }
}
