import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserTrips, previewTripDebrief } from "@/lib/data/trips";
import { formatTripDates } from "@/lib/dates";
import { isUuid } from "@/lib/ids";
import { vocab } from "@/lib/vocab";
import { debriefChips } from "@/lib/debrief";
import { LogoLockup } from "@/components/Logo";
import { PageFooter } from "@/components/PageFooter";
import { GoogleSignInButton, OrDivider } from "@/components/GoogleSignInButton";

/**
 * The wrap-up recap card — roadmap item #3. Unlike /lists/[slug] (deliberately
 * indexable, meant to be found), this is a capability URL like /join/[token]:
 * `noindex`, reachable only by whoever holds the link. It's meant to travel
 * further than an invite though (a group chat, a friend's Instagram Story),
 * which is why it carries its own debrief_token rather than share_token —
 * posting a recap publicly must never double as a way to join the trip.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  if (!isUuid(token)) {
    return { title: "Wrapped up — Who Brings What", robots: { index: false } };
  }
  const supabase = await createClient();
  let preview: Awaited<ReturnType<typeof previewTripDebrief>> = null;
  try {
    preview = await previewTripDebrief(supabase, token);
  } catch {
    // A transient failure shouldn't blank the unfurl — fall through to generic.
  }

  if (!preview) {
    return { title: "Wrapped up — Who Brings What", robots: { index: false } };
  }

  const dates = formatTripDates(preview.start_date, preview.end_date, preview.date_precision);
  const title = `${preview.name} — wrapped up`;
  // preview_trip_debrief does not return is_dinner, so the count stays unqualified.
  const description = [
    dates,
    `${preview.item_count} item${preview.item_count === 1 ? "" : "s"}.`,
  ]
    .filter(Boolean)
    .join(". ");

  return {
    title,
    description,
    robots: { index: false },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function DebriefPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!isUuid(token)) notFound();
  const supabase = await createClient();
  const preview = await previewTripDebrief(supabase, token);

  if (!preview) notFound();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  let isMember = false;
  if (user) {
    const myTrips = await getUserTrips(supabase, user.id);
    isMember = myTrips.some((t) => t.id === preview.id);
  }

  const v = vocab(preview.kind);
  const dates = formatTripDates(preview.start_date, preview.end_date, preview.date_precision);
  const chips = debriefChips(preview, v);

  return (
    <Shell>
      <p className="stencil text-pine">Trip debrief</p>
      <h1 className="mt-1 font-display text-[30px] font-bold leading-tight text-ink">
        {preview.name}
      </h1>
      <p className="mt-1 text-[13.5px] text-muted">
        {[dates, preview.location].filter(Boolean).join(" · ")}
      </p>

      {chips.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <span
              key={chip}
              className="inline-flex items-center rounded-full border border-hairline bg-surface px-2.5 py-1 text-[12.5px] text-muted"
            >
              {chip}
            </span>
          ))}
        </div>
      )}

      {preview.featured_note && (
        <p className="mt-4 bg-pine-soft/40 px-3 py-2 text-[13.5px] italic text-ink">
          &ldquo;{preview.featured_note}&rdquo;
        </p>
      )}

      {isMember ? (
        <div className="mt-7">
          <Link
            href={`/trips/${preview.id}`}
            className="block rounded-full bg-pine px-4 py-3 text-center text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
          >
            Back to your {v.noun}
          </Link>
        </div>
      ) : (
        <div className="mt-7 flex flex-col gap-3">
          <p className="text-[14px] text-muted">
            Everything fits — start your own {v.noun}.
          </p>
          <GoogleSignInButton next="/" />
          <OrDivider />
          <div className="flex gap-2">
            <Link
              href="/login?next=/"
              className="flex-1 rounded-full bg-pine px-4 py-3 text-center text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
            >
              Log in
            </Link>
            <Link
              href="/signup?next=/"
              className="flex-1 rounded-lg border border-hairline-strong px-4 py-3 text-center text-[15px] font-semibold text-ink transition-colors hover:border-pine hover:text-pine"
            >
              Create account
            </Link>
          </div>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md px-6 py-16">
      <div className="mb-4 flex justify-center">
        <Link href="/">
          <LogoLockup size={22} />
        </Link>
      </div>
      <main
        id="main-content"
        tabIndex={-1}
        className="border-t border-hairline-strong pt-6"
      >
        {children}
      </main>
      <PageFooter className="mt-4 text-center" />
    </div>
  );
}
