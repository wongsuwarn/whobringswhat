import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { previewTemplateBySlug } from "@/lib/data/trips";
import { templateProvenanceLine } from "@/lib/templates";
import { LogoLockup } from "@/components/Logo";
import { SubmitButton } from "@/components/SubmitButton";
import { startTripFromTemplateAction } from "./actions";

/**
 * A web-published packing list — the one page in the app meant to be found by
 * strangers. Reachable only after the owner took the separate, explicit
 * "Publish to the web" step (see 0055); a template that's merely public
 * in-app has no slug and 404s here. Deliberately indexable — the inverse of
 * /join/[token]'s noindex, because a published list is meant to be found
 * while a join link is a capability URL.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  let preview: Awaited<ReturnType<typeof previewTemplateBySlug>> = null;
  try {
    preview = await previewTemplateBySlug(supabase, slug);
  } catch {
    // A transient failure shouldn't blank the unfurl — fall through to generic.
  }

  if (!preview) {
    return { title: "Shared list — Who Brings What" };
  }

  const provenance = templateProvenanceLine({ ...preview, trip_location: null });
  const title = `${preview.name} — Who Brings What`;
  const description = [
    provenance,
    `${preview.items.length} item${preview.items.length === 1 ? "" : "s"}. A real group's list — start your own from it.`,
  ]
    .filter(Boolean)
    .join(". ");

  return {
    title,
    description,
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function PublicListPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { slug } = await params;
  const { error } = await searchParams;

  const supabase = await createClient();
  const preview = await previewTemplateBySlug(supabase, slug);
  if (!preview) notFound();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const provenance = templateProvenanceLine({ ...preview, trip_location: null });

  // Same grouping as the list screen itself — categories in name order,
  // headers only once there's more than one group to tell apart.
  const byCategory = new Map<string, typeof preview.items>();
  for (const item of preview.items) {
    const key = item.category ?? "Other";
    byCategory.set(key, [...(byCategory.get(key) ?? []), item]);
  }
  const showCategoryHeaders = byCategory.size > 1;

  // Google sign-in hands us a name worth pre-filling; a password account
  // doesn't carry one, so the field just starts blank and required.
  const knownName = user
    ? String(
        user.user_metadata?.full_name ?? user.user_metadata?.name ?? "",
      ).trim()
    : "";

  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-16">
      {/* Most visitors land here from a search result or a shared link, never
          having heard of the product — say who's hosting first. */}
      <div className="mb-6 flex justify-center">
        <Link href="/">
          <LogoLockup size={22} />
        </Link>
      </div>

      <main
        id="main-content"
        tabIndex={-1}
        className="border-t border-hairline-strong pt-6"
      >
        <h1 className="text-[30px] font-bold leading-tight text-ink">
          {preview.name}
        </h1>
        <p className="mt-1 text-[13.5px] text-muted">
          {[
            provenance,
            `${preview.items.length} item${preview.items.length === 1 ? "" : "s"}`,
            preview.fork_count > 0
              ? `Forked into ${preview.fork_count} trip${preview.fork_count === 1 ? "" : "s"}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {preview.description && (
          <p className="mt-3 text-[14px] leading-relaxed text-muted">
            {preview.description}
          </p>
        )}

        {error && (
          <p className="mt-5 bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
            {error}
          </p>
        )}

        {/* The fork CTA sits above the list: it's the one action the page
            offers, and a 26-item list would otherwise bury it. */}
        <form
          action={startTripFromTemplateAction}
          className="mt-6 flex flex-col gap-3 rounded-xl border border-dashed border-hairline-strong p-4"
        >
          <input type="hidden" name="slug" value={preview.slug} />
          <input type="hidden" name="template_id" value={preview.id} />
          <p className="stencil text-pine">Start a trip from this list</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              name="trip_name"
              required
              defaultValue={`${preview.name} trip`}
              aria-label="Trip name"
              className="min-w-0 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
            />
            <input
              name="display_name"
              required
              defaultValue={knownName}
              placeholder="Your name"
              aria-label="Your name"
              className="min-w-0 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
            />
            <SubmitButton className="shrink-0 rounded-lg bg-pine px-5 py-2 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep">
              Start
            </SubmitButton>
          </div>
          {!user && (
            <p className="text-[12.5px] leading-snug text-faint">
              You&apos;ll be asked to sign in first — an account is just an
              email and a password, and you&apos;ll come straight back here.{" "}
              <Link
                href="/trust"
                className="text-muted underline underline-offset-2 hover:text-pine"
              >
                How we treat your stuff
              </Link>
            </p>
          )}
        </form>

        {/* Kit List: the ruled "list material" field — same shape as
            GroupSections on the full list page — rather than a boxed
            card, since this preview is a real packing list on the paper. */}
        <div className="mt-6 border-t-2 border-b border-t-ink border-b-hairline-strong bg-surface">
          {[...byCategory.entries()].map(([category, items], idx) => (
            <div key={category}>
              {showCategoryHeaders && (
                <h2
                  className={`stencil px-4 pb-1.5 text-faint ${
                    idx > 0 ? "mt-2 border-t border-hairline pt-4" : "pt-3"
                  }`}
                >
                  {category}
                </h2>
              )}
              <ul>
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-baseline gap-2 border-b border-hairline px-4 py-2.5 last:border-0"
                  >
                    <span className="text-[14.5px] text-ink">
                      {item.name}
                      {item.quantity_needed > 1 && (
                        <span className="text-muted"> ×{item.quantity_needed}</span>
                      )}
                    </span>
                    {item.notes && (
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">
                        {item.notes}
                      </span>
                    )}
                    {item.pack_last && (
                      <span className="stencil ml-auto shrink-0 text-faint">
                        Grab last
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </main>

      <p className="mt-4 text-center text-[12.5px] text-faint">
        Shared on{" "}
        <Link
          href="/"
          className="text-muted underline underline-offset-2 hover:text-pine"
        >
          Who Brings What
        </Link>{" "}
        — shared packing for group trips. Questions?{" "}
        <a
          href="mailto:hello@wepacktogether.com"
          className="text-muted underline underline-offset-2 hover:text-pine"
        >
          hello@wepacktogether.com
        </a>
      </p>
    </div>
  );
}
