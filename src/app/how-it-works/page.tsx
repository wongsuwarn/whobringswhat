import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import {
  BalanceBars,
  Course,
  Dish,
  GuestScreen,
  MenuCard,
} from "@/components/dinner-mocks";
import { LogoLockup } from "@/components/Logo";
import { PageFooter } from "@/components/PageFooter";
import { RegionToggle } from "@/components/RegionToggle";
import { SuggestionMark } from "@/components/SuggestionMark";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";
import { REGION_COPY } from "@/lib/region-copy";
import { requestRegion } from "@/lib/region-request";
import { createClient } from "@/lib/supabase/server";
import { isFounder } from "@/lib/ops/founder";
import { createDemoDinnerAction } from "@/app/actions";

type HowItWorksProps = {
  searchParams: Promise<{ region?: string | string[] }>;
};

export async function generateMetadata({
  searchParams,
}: HowItWorksProps): Promise<Metadata> {
  const { region: regionParam } = await searchParams;
  const region = await requestRegion(regionParam);
  const counted = REGION_COPY[region].unit;
  return {
    title: "How it works — Who Brings What",
    description: `How a shared meal comes together in Who Brings What: one link, replies without an account, dishes by course, and a balance view that counts ${counted} against who's coming.`,
  };
}

/**
 * The explainer, reachable signed in (Account → More, and the desktop
 * header) and signed out. Same linen ground and the same `dinner-mocks.tsx`
 * specimens as `Landing.tsx`, so the two read as one place; what differs is
 * a page-level `<h1>` instead of a hero, and — signed in — a close that
 * offers the sample dinner rather than a sign-up.
 *
 * Server-rendered with no client component. The sample button is an ordinary
 * `<form action>`, so it works with JavaScript off.
 */
export default async function HowItWorksPage({ searchParams }: HowItWorksProps) {
  const { region: regionParam } = await searchParams;
  const region = await requestRegion(regionParam);
  const copy = REGION_COPY[region];
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="kit-page dinner flex grow flex-col bg-paper">
      <ViewTransitionOptIn />
      {user ? (
        <AppHeader showOps={isFounder(user.email)} width="wide" />
      ) : (
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 pt-6 sm:px-8 sm:pt-8">
          <Link
            href="/"
            aria-label="Who Brings What home"
            className="vt-brand inline-flex min-w-0 items-center"
          >
            <LogoLockup size={20} />
          </Link>
          <div className="flex flex-col items-end gap-1.5">
            <p className="stencil flex flex-none items-center gap-2 whitespace-nowrap text-faint sm:gap-2.5">
              <Link
                href="/login"
                className="inline-flex min-h-6 items-center transition-colors hover:text-ink"
              >
                Log in
              </Link>
              <span aria-hidden="true">·</span>
              <Link
                href="/signup?next=%2Fdinners%2Fnew"
                className="inline-flex min-h-6 items-center transition-colors hover:text-pine"
              >
                Sign up
              </Link>
            </p>
            <RegionToggle region={region} />
          </div>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="flex grow flex-col">
        <div className="mx-auto w-full max-w-6xl px-5 pb-10 pt-12 sm:px-8 sm:pt-16">
          {user ? (
            <div className="mb-6 flex justify-end">
              <RegionToggle region={region} />
            </div>
          ) : null}
          <h1 className="font-display text-statement font-semibold text-ink">
            Everyone&rsquo;s bringing something.
            <span className="block text-faint">
              Nobody&rsquo;s quite sure what.
            </span>
          </h1>
          <h2 className="mt-10 max-w-[20ch] font-display text-entry font-semibold text-ink">
            How a dinner comes together
          </h2>
          <p className="mt-3 max-w-[52ch] text-lead text-pretty text-faint">
            One person starts it, everyone else replies from a link, and the
            menu fills in as they do. Here&rsquo;s the whole thing, in five
            steps.
          </p>

          <Step
            n="1"
            title="Start it"
            body={
              <>
                Say what it is, where and when, and how many ovens there are.{" "}
                {copy.limitFlat} That makes a link and a five-character code.
              </>
            }
          >
            <MenuCard title="Friendsgiving at ours" meta={copy.guestWhen}>
              <p className="mt-4 text-[15px] text-muted">{copy.venueLine}</p>
            </MenuCard>
          </Step>

          <Step
            n="2"
            title="Send the link"
            body={
              <>
                Paste it into the group chat. Guests reply with their name,
                whether they&rsquo;re in, who&rsquo;s with them and anything
                they can&rsquo;t eat &mdash; no account needed. To put their
                name on a dish they sign in once, with Google or an email.
              </>
            }
          >
            <GuestScreen when={copy.guestWhen} />
          </Step>

          <Step
            n="3"
            title="Dishes go on by course"
            body={
              <>
                {copy.courses} Each dish says how many it serves, whether it
                needs the oven, and what&rsquo;s in it. A dish with
                nobody&rsquo;s name on it is a gap, and it shows as one.
              </>
            }
          >
            <MenuCard title="Friendsgiving at ours" meta="12 coming">
              <Course name="Mains">
                <Dish name="Roast turkey" who="Maya" note="Needs oven" />
              </Course>
              <Course name="Sides">
                <Dish name="Roasted squash salad" who="Dani" note="Vegan · gluten-free" />
                <Dish name="Stuffing" state="gap" note="Needs oven" />
              </Course>
              <Course name="Drinks">
                <Dish name="Apple cider" who="Luis" />
              </Course>
            </MenuCard>
          </Step>

          <Step
            n="4"
            title="Watch the balance"
            body={
              <>
                {copy.balanceHow}
              </>
            }
          >
            <MenuCard title="The table" meta="Friendsgiving at ours">
              <div className="mt-4">
                <BalanceBars
                  coming={12}
                  unit={copy.unit}
                  rows={[
                    { label: "Mains", covered: 12 },
                    { label: "Sides", covered: 5, gap: "Sides short by 7" },
                    { label: copy.courseDessert, covered: 26 },
                    { label: "Drinks", covered: 12 },
                  ]}
                />
              </div>
              <ul className="mt-5 space-y-1 border-t border-hairline pt-4 text-[15px] text-amber-deep">
                <li>{copy.balanceWarning}</li>
                <li>Two things want the oven at 4pm.</li>
              </ul>
            </MenuCard>
          </Step>

          <Step
            n="5"
            title="Fill the gaps"
            body={
              <>
                Someone can say they&rsquo;ll backstop a course, so a gap has
                a person next to it. The sample dinner also shows an idea in a
                dotted ring for a short course &mdash; a suggestion, not
                anybody&rsquo;s promise, and one tap puts it in the &ldquo;What
                are you bringing?&rdquo; box for whoever wants it.
              </>
            }
          >
            <MenuCard title="Sides" meta={copy.portionsMeta}>
              <ul className="mt-3">
                <Dish name="Roasted squash salad" who="Dani" />
                <Dish name="Green beans with lemon" state="idea" note="Serves 8" />
              </ul>
              <p className="mt-4 flex items-center gap-2 border-t border-hairline pt-4 text-[14px] text-muted">
                <SuggestionMark small />
                An idea, until someone takes it.
              </p>
            </MenuCard>
          </Step>

          <div className="mt-14 border-t border-hairline-strong pt-10 sm:mt-20">
            {user ? (
              <>
                <h2 className="max-w-[22ch] font-display text-statement font-semibold text-ink">
                  That&rsquo;s the lot.
                </h2>
                <p className="mt-4 max-w-[46ch] text-lead text-faint">
                  Or see it running &mdash; the Friendsgiving above is a real
                  sample dinner you can poke at, and delete whenever.
                </p>
                <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
                  <form action={createDemoDinnerAction} className="flex">
                    <button
                      type="submit"
                      className="inline-flex min-h-12 items-center rounded-full bg-pine px-7 text-[16px] font-semibold text-white transition-colors hover:bg-pine-deep"
                    >
                      Open the sample dinner
                    </button>
                  </form>
                  <Link
                    href="/"
                    className="inline-flex min-h-6 items-center text-aside text-faint underline underline-offset-2 hover:text-pine"
                  >
                    Back to your dinners and trips
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h2 className="max-w-[20ch] font-display text-statement font-semibold text-ink">
                  Send one link, not forty messages.
                </h2>
                <p className="mt-4 max-w-[48ch] text-lead text-faint">
                  Free, no ads, nothing to install &mdash; it&rsquo;s just a
                  link.
                </p>
                <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
                  <Link
                    href="/signup?next=%2Fdinners%2Fnew"
                    className="inline-flex min-h-12 items-center rounded-full bg-pine px-7 text-[16px] font-semibold text-white transition-colors hover:bg-pine-deep"
                  >
                    Start a dinner
                  </Link>
                  <p className="text-aside text-faint">
                    Been given a code?{" "}
                    <Link
                      href="/join"
                      className="font-medium text-ink underline underline-offset-2 hover:text-pine"
                    >
                      Join with it
                    </Link>
                    .
                  </p>
                </div>
              </>
            )}
            <p className="mt-8 max-w-[60ch] text-aside text-faint">
              Packing for a trip rather than feeding people? Shared packing
              lists, households and coverage still work the same way &mdash;
              choose a trip or an event when you start one.
            </p>
            <PageFooter trust legal tone="marketing" className="mt-8" />
          </div>
        </div>
      </main>
    </div>
  );
}

function Step({
  n,
  title,
  body,
  children,
}: {
  n: string;
  title: string;
  body: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-12 grid gap-x-16 gap-y-6 border-t border-hairline-strong pt-8 sm:mt-16 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start">
      <div className="min-w-0">
        <p className="stencil text-pine">Step {n}</p>
        <h3 className="mt-2 font-display text-[28px] font-semibold leading-tight text-ink sm:text-[32px]">
          {title}
        </h3>
        <p className="mt-3 max-w-[46ch] text-read text-faint">{body}</p>
      </div>
      {children}
    </section>
  );
}
