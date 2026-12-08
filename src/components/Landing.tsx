/* eslint-disable @next/next/no-html-link-for-pages --
 * Deliberate: `next/link` performs a same-document router push, which can't
 * start the cross-document view transition `ViewTransitionOptIn` sets up, so
 * every outbound link here is a plain `<a>`. The cost is no route prefetch.
 */
import type { ReactNode } from "react";
import {
  BalanceBars,
  Course,
  DINNER_CAST,
  Dish,
  GuestInitial,
  GuestScreen,
  MenuCard,
} from "@/components/dinner-mocks";
import { LogoLockup } from "@/components/Logo";
import { PageFooter } from "@/components/PageFooter";
import { RegionToggle } from "@/components/RegionToggle";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";
import { REGION_COPY, type Region } from "@/lib/region-copy";
import { SITE_DESCRIPTION } from "@/lib/site-copy";

/**
 * The front door for signed-out visitors. Invite links never land here —
 * they go straight to `/join/[token]`. This page greets people with no
 * dinner in hand yet: search, word of mouth, or a code read out over the
 * phone.
 *
 * The idea is the menu card. A shared meal already has one in everybody's
 * head — mains, sides, puddings, drinks — and the product is that card
 * filling itself in from the group chat. So the page is a linen cloth with
 * white cards on it, course names in the menu face, and each dish running a
 * dotted leader to whoever's bringing it, the way a menu runs a dish to its
 * price.
 *
 * Server-rendered: no client component, no script, no motion, so
 * it is finished with JavaScript off and under reduced motion by
 * construction. UK/US wording comes from `REGION_COPY`. Every specimen
 * draws from `dinner-mocks.tsx`; the balance
 * numbers are the seeded sample dinner's (migration 0123), not invented.
 *
 * Trust lines are plain facts and must stay checkably true — they move in
 * the same commit as `/trust` if any of them ever changes.
 */
export function Landing({ region }: { region: Region }) {
  const copy = REGION_COPY[region];
  return (
    <div className="kit-page dinner grow bg-paper">
      <ViewTransitionOptIn />
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 pt-6 sm:px-8 sm:pt-8">
        <span className="vt-brand inline-flex min-w-0 items-center">
          <LogoLockup size={20} />
        </span>
        <div className="flex flex-col items-end gap-1.5">
          <p className="stencil flex flex-none items-center gap-2 whitespace-nowrap text-faint sm:gap-2.5">
            <a
              href="/login"
              className="inline-flex min-h-6 items-center transition-colors hover:text-ink"
            >
              Log in
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/signup?next=%2Fdinners%2Fnew"
              className="inline-flex min-h-6 items-center transition-colors hover:text-pine"
            >
              Sign up
            </a>
          </p>
          <RegionToggle region={region} />
        </div>
      </div>

      <main id="main-content" tabIndex={-1}>
        {/* ── Hero: what it is, the recognition pair, the three lines that
            make the problem concrete, and the card that answers them. ── */}
        <section className="mx-auto grid w-full max-w-6xl gap-x-16 gap-y-10 px-5 pb-14 pt-10 sm:px-8 sm:pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start">
          <div className="min-w-0">
            <p className="stencil text-pine">{SITE_DESCRIPTION}</p>
            <h1 className="mt-4 font-display text-display font-semibold text-ink">
              Everyone&rsquo;s bringing something.
              <span className="block text-faint">
                Nobody&rsquo;s quite sure what.
              </span>
            </h1>
            <p className="mt-6 max-w-[46ch] text-lead text-pretty text-ink">
              One link for the group chat. People say they&rsquo;re coming and
              what they&rsquo;re bringing, and everyone can see what the table
              is still missing.
            </p>

            <ul className="mt-6 space-y-2.5 text-read text-ink">
              <HeroLine mark="promised">{copy.heroPromised}</HeroLine>
              <HeroLine mark="gap">{copy.heroVeg}</HeroLine>
              <HeroLine mark="gap">
                The plates &mdash; nobody&rsquo;s yet
              </HeroLine>
            </ul>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              <a
                href="/landing-cta/hero"
                rel="nofollow"
                className="inline-flex min-h-12 items-center rounded-full bg-pine px-7 text-[16px] font-semibold text-white transition-colors hover:bg-pine-deep"
              >
                Start a dinner
              </a>
              <p className="text-aside text-faint">
                <span className="font-semibold text-ink">
                  Free. No ads. No tracking.
                </span>{" "}
                Guests don&rsquo;t need an account to reply.
              </p>
            </div>
            <p className="mt-4 text-aside text-faint">
              Been given a code?{" "}
              <a
                href="/join"
                className="font-medium text-ink underline underline-offset-2 hover:text-pine"
              >
                Join with it
              </a>
              .
            </p>
          </div>

          <MenuCard
            title={copy.menuTitle}
            meta={copy.menuMeta}
            className="lg:mt-2"
          >
            <Course name="Mains">
              <Dish name={copy.dishMain} who="Tom" />
            </Course>
            <Course name="Sides">
              <Dish name={copy.dishSide} who="Nadia" />
              <Dish name={copy.dishVeg} state="gap" />
            </Course>
            <Course name={copy.courseDessert} tally="3 for 10">
              <Dish name={copy.dishSweet1} who="Ana" />
              <Dish name="Brownies" who="Sam" />
              <Dish name={copy.dishSweet3} who="Luis" />
            </Course>
            <Course name="Essentials">
              <Dish name="Plates" state="gap" />
            </Course>
          </MenuCard>
        </section>

        {/* ── The guest's side: the minute it actually takes. ─────────── */}
        <section className="border-t border-hairline-strong">
          <div className="mx-auto grid w-full max-w-6xl gap-x-16 gap-y-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center">
            <div className="min-w-0">
              <p className="stencil text-faint">For your guests</p>
              <h2 className="mt-3 max-w-[18ch] font-display text-statement font-semibold text-ink">
                They tap the link. That&rsquo;s most of it.
              </h2>
              <p className="mt-5 max-w-[46ch] text-lead text-pretty text-faint">
                Their name, whether they&rsquo;re in, who&rsquo;s with them
                and anything they can&rsquo;t eat. No account, no app,
                nothing to install.
              </p>
              <p className="mt-4 max-w-[46ch] text-read text-faint">
                Putting your name on a dish is a quick sign-in &mdash; Google
                or an email &mdash; and you land straight back on the dinner.
              </p>
              <div className="mt-6 flex items-center gap-1.5" aria-hidden="true">
                <GuestInitial colour={DINNER_CAST.nadia}>N</GuestInitial>
                <GuestInitial colour={DINNER_CAST.tom}>T</GuestInitial>
                <GuestInitial colour={DINNER_CAST.ana}>A</GuestInitial>
                <GuestInitial colour={DINNER_CAST.sam}>S</GuestInitial>
                <GuestInitial colour={DINNER_CAST.luis}>L</GuestInitial>
              </div>
            </div>
            <GuestScreen when={copy.guestWhen} />
          </div>
        </section>

        {/* ── The balance view, on the one dark band. Linen bars on plum:
            damson on plum would disappear. ───────────────────────────── */}
        <section className="kit-band bg-board text-paper">
          <div className="mx-auto grid w-full max-w-6xl gap-x-16 gap-y-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[minmax(0,1fr)_460px] lg:items-start">
            <div className="min-w-0">
              <p className="stencil text-quiet-board">The balance</p>
              <h2 className="mt-3 max-w-[16ch] font-display text-statement font-semibold text-paper">
                Does the table add up?
              </h2>
              <p className="mt-5 max-w-[46ch] text-lead text-pretty text-quiet-board">
                {copy.balanceLead}
              </p>
              <p className="mt-4 max-w-[46ch] text-read text-quiet-board">
                In the sample dinner, a short course gets an idea in a dotted
                ring. It&rsquo;s nobody&rsquo;s promise until someone takes it.
              </p>
            </div>
            <div className="border border-rule-board px-5 py-6 sm:px-7 sm:py-7">
              <p className="font-display text-[22px] font-semibold text-paper">
                Friendsgiving at ours
              </p>
              <div className="mt-4">
                <BalanceBars
                  tone="board"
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
              <p className="mt-5 border-t border-rule-board pt-4 text-[15px] text-amber-line">
                {copy.balanceWarning}
              </p>
              <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px] text-paper">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block h-3.5 w-3.5 rounded-full border-[1.5px] border-dotted border-quiet-board"
                  />
                  <span className="stencil text-quiet-board">Idea</span>
                </span>
                Green beans with lemon &mdash; serves 8
              </p>
            </div>
          </div>
        </section>

        {/* ── Two short ones: who can eat what, and the non-dishes. ───── */}
        <section className="mx-auto grid w-full max-w-6xl gap-x-16 gap-y-14 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-2">
          <div className="min-w-0">
            <p className="stencil text-faint">Who can eat what</p>
            <h2 className="mt-3 max-w-[18ch] font-display text-statement font-semibold text-ink">
              Nobody finds out at the table.
            </h2>
            <p className="mt-5 max-w-[44ch] text-read text-faint">
              Guests note what they can&rsquo;t eat when they reply. Dishes say
              what&rsquo;s in them. When the two don&rsquo;t meet, the dinner
              says so in one plain line.
            </p>
            <MenuCard
              title="Friendsgiving at ours"
              meta="12 coming · 1 vegan · 1 nut-free"
              className="mt-7"
            >
              <Course name="Sides">
                <Dish
                  name="Roasted squash salad"
                  who="Dani"
                  note="Vegan · gluten-free"
                />
              </Course>
              <Course name={copy.courseDessert}>
                <Dish name="Pecan pie" who="Ana" note="Contains nuts" />
              </Course>
              <ul className="mt-5 space-y-1 border-t border-hairline pt-4 text-[15px] text-amber-deep">
                <li>Nothing yet for the vegan.</li>
                <li>One dish contains nuts; one guest is nut-free.</li>
              </ul>
            </MenuCard>
          </div>

          <div className="min-w-0">
            <p className="stencil text-faint">Not everything is a dish</p>
            <h2 className="mt-3 max-w-[18ch] font-display text-statement font-semibold text-ink">
              Plates, ice, and one oven.
            </h2>
            <p className="mt-5 max-w-[44ch] text-read text-faint">
              The plates and the ice get a name too. Dishes that need heating
              say so, and someone can stand behind a course so a gap has a
              person next to it.
            </p>
            <MenuCard
              title="Friendsgiving at ours"
              meta={copy.essentialsWhen}
              className="mt-7"
            >
              <Course name="Essentials">
                <Dish name="Plates and cutlery" who="Priya" note="14 of 14" />
                <Dish name="Ice" state="gap" note="0 of 2" />
              </Course>
              <ul className="mt-5 space-y-1 border-t border-hairline pt-4 text-[15px] text-amber-deep">
                <li>Two things want the oven at 4pm.</li>
                <li>Sides short by 7 &mdash; Maya&rsquo;s backstopping</li>
              </ul>
            </MenuCard>
          </div>
        </section>

        {/* ── Trust, as plain facts. ────────────────────────────────── */}
        <section className="border-t border-hairline-strong">
          <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
            <p className="stencil text-faint">The small print, in large print</p>
            <h2 className="mt-3 font-display text-statement font-semibold text-ink">
              What it doesn&rsquo;t do.
            </h2>
            <dl className="mt-8 grid gap-x-10 border-t border-hairline-strong sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Free.", "No price, no plans, no ads."],
                ["No analytics scripts.", "On any page. Nothing watches you plan a dinner."],
                ["Email is for signing in.", "No marketing email, no newsletters, no “we miss you”."],
                ["Export it, or delete it.", "Every dinner exports in full. Delete one and it’s gone, not archived."],
              ].map(([title, body]) => (
                <div key={title} className="border-b border-hairline py-4">
                  <dt className="text-read font-semibold text-ink">{title}</dt>
                  <dd className="mt-1 text-read text-faint">{body}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 text-aside text-faint">
              Every one of those is checkable &mdash;{" "}
              <a
                href="/trust"
                className="font-medium text-ink underline underline-offset-2 hover:text-pine"
              >
                here&rsquo;s how we treat your stuff
              </a>
              .
            </p>
          </div>
        </section>

        {/* ── Closing. ──────────────────────────────────────────────── */}
        <section className="border-t border-hairline-strong">
          <div className="mx-auto w-full max-w-6xl px-5 pb-12 pt-14 sm:px-8 sm:pt-20">
            <h2 className="max-w-[20ch] font-display text-statement font-semibold text-ink">
              Send one link, not forty messages.
            </h2>
            <p className="mt-4 max-w-[48ch] text-lead text-pretty text-faint">
              {copy.occasions} Start it, paste the link, and watch the card
              fill in.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
              <a
                href="/landing-cta/closing"
                rel="nofollow"
                className="inline-flex min-h-12 items-center rounded-full bg-pine px-7 text-[16px] font-semibold text-white transition-colors hover:bg-pine-deep"
              >
                Start a dinner
              </a>
              <p className="text-aside text-faint">
                Free, and it takes about a minute.
              </p>
            </div>
            <p className="mt-6 max-w-[60ch] text-aside text-faint">
              Been given a code?{" "}
              <a
                href="/join"
                className="font-medium text-ink underline underline-offset-2 hover:text-pine"
              >
                Join with it
              </a>
              . Sent an invite link? Open it &mdash; you can reply without an
              account.
            </p>
            <PageFooter trust legal tone="marketing" className="mt-8" />
          </div>
        </section>
      </main>
    </div>
  );
}

function HeroLine({
  mark,
  children,
}: {
  mark: "promised" | "gap";
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className={`h-[18px] w-[18px] flex-none rounded-full ${
          mark === "promised"
            ? "bg-muted"
            : "border-2 border-amber-deep bg-amber-soft"
        }`}
      />
      <span>{children}</span>
    </li>
  );
}
