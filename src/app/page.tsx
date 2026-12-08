import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getTripLists, getTripMembers, getUserTrips } from "@/lib/data/trips";
import {
  listStats,
  residueStats,
  unreturnedGearCount,
  yoursStillToPack,
} from "@/lib/items";
import {
  datesAreProvisional,
  daysUntil,
  focalDateParts,
  formatTimeOfDay,
  formatTripDates,
  leaveLabel,
  tripPhase,
} from "@/lib/dates";
import { AppHeader } from "@/components/AppHeader";
import { AvatarCluster } from "@/components/Avatar";
import { InviteCodeEntry } from "@/components/InviteCodeEntry";
import { Landing } from "@/components/Landing";
import { requestRegion } from "@/lib/region-request";
import { PageFooter } from "@/components/PageFooter";
import { ProgressBar } from "@/components/ProgressBar";
import { SectionHeader } from "@/components/SectionHeader";
import { StaticMap } from "@/components/StaticMap";
import { WeatherStrip } from "@/components/WeatherStrip";
import { comingLine, focalNarrative, type NarrativeSegment } from "@/lib/focal";
import { mapsDirectionsUrl } from "@/lib/maps";
import { getTripWeather, type TripWeather } from "@/lib/weather";
import { progressCount, progressLabel, progressWord } from "@/lib/progress";
import {
  sortActiveGatherings,
  sortPastGatherings,
  splitNextUp,
} from "@/lib/dashboard";
import {
  BagIcon,
  ClipboardCheckIcon,
  ClockIcon,
  EventIcon,
  FlameIcon,
  MoonIcon,
  TentIcon,
  TripIcon,
  UsersIcon,
} from "@/components/icons";
import { isFounder } from "@/lib/ops/founder";
import { UMBRELLA_NOUN, vocab } from "@/lib/vocab";
import {
  createDemoDinnerAction,
  createDemoEventAction,
  createDemoTripAction,
} from "./actions";
import type { Trip } from "@/types/models";

/**
 * Home: trips, and only trips. Each card practices progressive disclosure in
 * miniature — a group trip shows people and coverage gaps, a solo trip shows
 * neither. The one group signal important enough to surface before you even
 * open a trip is the amber "still need someone" count.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string | string[] }>;
}) {
  const [{ region }, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Signed out, / is the front door, not a bounce to a login form — the
  // product gets to introduce itself before asking for anything.
  if (!user) return <Landing region={await requestRegion(region)} />;

  const trips = await getUserTrips(supabase, user.id);

  // Which gathering will lead the page is knowable from `trips` alone —
  // `sortActiveGatherings`/`splitNextUp` read only `start_date`/`is_demo`,
  // and `tripPhase` only the date fields — so the focal's forecast starts
  // now and resolves alongside the per-trip lists below rather than after
  // them. This is the front door and it made no external call at all before
  // this; chaining two 2s-timeout fetches on the end of it would have been
  // felt. Same shape `getTripBundle` already uses for the trip page's own
  // weather. `getTripWeather` still short-circuits before any request on the
  // common case (no postcode, vague dates, outside the forecast window).
  const focalTrip =
    splitNextUp(
      sortActiveGatherings(
        trips
          .filter(
            (t) =>
              !t.is_demo &&
              tripPhase(t.start_date, t.end_date, t.date_precision) !== "past",
          )
          .map((trip) => ({ trip })),
      ),
    ).focal?.trip ?? null;
  const weatherPromise = focalTrip
    ? getTripWeather(focalTrip)
    : Promise.resolve(null);

  const summaries = await Promise.all(
    trips.map(async (trip) => {
      const [lists, members] = await Promise.all([
        getTripLists(supabase, trip.id),
        getTripMembers(supabase, trip.id),
      ]);
      const items = lists.flatMap((l) => l.items);
      const phase = tripPhase(trip.start_date, trip.end_date, trip.date_precision);
      // Group-ness counts packers, not bodies (AGENTS.md) — a dependent never
      // switches on coordination vocabulary, personal-obligation signals
      // included.
      const isGroupTrip = members.filter((m) => !m.is_dependent).length > 1;
      // A personal list is not shared progress. Keep it out of a group card's
      // coverage roll-up while retaining it in the viewer's own readiness.
      const progressItems = isGroupTrip
        ? lists
            .filter((list) => list.owner_member_id === null)
            .flatMap((list) => list.items)
        : items;
      const stats = listStats(progressItems);
      const currentMember = members.find((m) => m.user_id === user.id) ?? null;
      const residue = residueStats(items);
      return {
        trip,
        members,
        stats,
        phase,
        isGroupTrip,
        residue,
        yours: currentMember ? yoursStillToPack(items, currentMember.id) : 0,
        unreturnedGear:
          phase === "past" ? unreturnedGearCount(lists, isGroupTrip) : 0,
        currentMemberId: currentMember?.id ?? null,
        // The focal's one concrete sentence. Derived from the same shared
        // item set the coverage fraction uses — a personal list is already
        // filtered out of `progressItems` on a group trip and must stay out
        // of anything the group reads. Pure array work over data already
        // fetched, so computing it for every gathering costs nothing even
        // though only the focal renders it.
        narrative: focalNarrative({
          items: progressItems,
          members,
          phase,
          isGroupTrip,
          residue,
          currentMemberId: currentMember?.id ?? null,
        }),
      };
    }),
  );

  // Ordering lives in src/lib/dashboard.ts, unchanged and unit-tested: by
  // start date, undated last, and a sample below real gatherings — it stops
  // being the main event the moment someone has their own.
  const active = sortActiveGatherings(
    summaries.filter((s) => s.phase !== "past"),
  );
  const past = sortPastGatherings(summaries.filter((s) => s.phase === "past"));

  // A sample is never the account's own plan, so it never leads the page and
  // never joins the list of what's coming up — at any number of real
  // gatherings, first day included (captain decision, 2026-08-05). It stays a
  // real, explorable trip; it just lives in the "Samples" disclosure below
  // rather than in "Next up"/"After that". This replaces the old
  // SAMPLE_COLLAPSE_THRESHOLD, which let a sample stand in as a brand-new
  // account's own "Next up" until they had two gatherings of their own.
  const mainActive = active.filter((s) => !s.trip.is_demo);
  const collapsedSamples = active.filter((s) => s.trip.is_demo);

  // Real (non-demo) gatherings, trips + events combined — same count the
  // account page's lifetime "Gatherings" stat uses. With none of them, the
  // account is a first-timer whatever samples it happens to hold, so it gets
  // the guiding branch below rather than a page whose main flow is empty.
  const realGatheringsCount = summaries.filter((s) => !s.trip.is_demo).length;
  const showFirstTimer = realGatheringsCount === 0;

  // "Next up" is the first gathering in the order above — nothing is ranked,
  // reweighted or hidden. A gathering already underway leads because it
  // started before the ones that haven't (see src/lib/dashboard.ts).
  const { focal, rest } = splitNextUp(mainActive);

  // Started before the summaries above; collected here. The two services it
  // may have called are `fetch`-cached by Next and are the same two the trip
  // header already uses, disclosed on /trust and /privacy.
  const focalWeather = await weatherPromise;

  // Per kind: a sample trip and a sample event are independent (0033), so each
  // offer hides only once *its* sample exists.
  const hasDemoTrip = summaries.some(
    (s) => s.trip.is_demo && s.trip.kind === "trip" && s.trip.is_dinner !== true,
  );
  const hasDemoEvent = summaries.some(
    (s) => s.trip.is_demo && s.trip.kind === "event",
  );
  const hasDemoDinner = summaries.some(
    (s) => s.trip.is_demo && s.trip.is_dinner === true,
  );

  return (
    <>
      {/* The page canvas widens at `lg` so the focal gathering has real room
          to arrive; below that it keeps the ordinary app measure. The header
          takes the matching width so its own row stays aligned with the
          content beneath it — the same `desktop-wide` contract the list
          page's utility rail already uses. */}
      <AppHeader showOps={isFounder(user.email)} width="desktop-wide" />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-6 sm:py-14 lg:max-w-6xl"
      >
        {/* Title and the creation action are one movement at the top of
            the page (calibration hierarchy step 2), so the primary path
            isn't beneath a list that only grows. The quiet sample offers stay
            beside New rather than moving off on their own. */}
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5">
          <h1 className="text-[32px] font-bold leading-tight text-ink">
            {UMBRELLA_NOUN}
          </h1>

          {/* The first-timer branch below owns both creation and the sample
              offers outright, so this header action would only repeat them. */}
          {!showFirstTimer && (
            <div className="flex flex-col items-start gap-2.5 sm:items-end">
              {/* One button, not a trip/event pair: the create form opens on
                  its own kind toggle as its first control, so asking the
                  question twice only put the choice before the page it
                  belongs on. Under {UMBRELLA_NOUN} the bare "New" is
                  unambiguous. */}
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/trips/new"
                  className="inline-flex items-center gap-2 rounded-full bg-pine px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-pine-deep"
                >
                  <span aria-hidden="true">+</span> New
                </Link>
                <Link
                  href="/dinners/new"
                  className="text-[13.5px] font-medium text-pine underline underline-offset-2 transition-colors hover:text-pine-deep"
                >
                  Plan a dinner
                </Link>
              </div>

              {/* Stays available for good, not just on an empty account: the
                  group features are easy to miss if your own first trip is a
                  solo one. Each offer hides only once its own sample exists —
                  that sample is in the list below. */}
              {(!hasDemoTrip || !hasDemoEvent || !hasDemoDinner) && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {!hasDemoTrip && (
                    <form action={createDemoTripAction} className="flex">
                      <button
                        type="submit"
                        className="text-[13.5px] text-muted underline underline-offset-2 transition-colors hover:text-pine"
                      >
                        or see a sample trip
                      </button>
                    </form>
                  )}
                  {!hasDemoTrip && !hasDemoEvent && (
                    <span className="text-[13.5px] text-faint" aria-hidden="true">
                      ·
                    </span>
                  )}
                  {!hasDemoEvent && (
                    <form action={createDemoEventAction} className="flex">
                      <button
                        type="submit"
                        className="text-[13.5px] text-muted underline underline-offset-2 transition-colors hover:text-pine"
                      >
                        {hasDemoTrip ? "or see a sample event" : "or a sample event"}
                      </button>
                    </form>
                  )}
                  {(!hasDemoTrip || !hasDemoEvent) && !hasDemoDinner && (
                    <span className="text-[13.5px] text-faint" aria-hidden="true">
                      ·
                    </span>
                  )}
                  {!hasDemoDinner && (
                    <form action={createDemoDinnerAction} className="flex">
                      <button
                        type="submit"
                        className="text-[13.5px] text-muted underline underline-offset-2 transition-colors hover:text-pine"
                      >
                        or see a sample dinner
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

      {showFirstTimer ? (
        /* An account with nothing of its own is this app's worst moment:
           everything that makes it different from a checklist — coverage,
           offers, the charge pile — only shows up once there's a group and
           some data. So say what it does, and offer a real trip to poke at
           rather than a screenshot. This is the branch for a first-timer
           holding samples too, not only a literally empty account: a sample
           is never dressed up as the visitor's own "Next up", so without
           this the moment after "Explore the sample trip" would be a page
           with no guidance left on it.
           This branch converges on the same primary/quiet grammar the
           non-empty branch below already uses: one filled button is the one
           real path (Create a trip or event), the samples are a quiet
           secondary offer below a hairline. The empty account is a
           reading movement rather than an index, so it keeps the ordinary
           app measure even where the page canvas widens. */
        <div className="mt-8 max-w-2xl">
          <p className="text-[14px] leading-relaxed text-muted">
            Who Brings What keeps track of who&apos;s bringing what — for a
            shared dinner, a weekend away or a Saturday get-together.
          </p>

          {/* One button here too, but it keeps saying both words: the header's
              bare "New" sits under {UMBRELLA_NOUN}, while this is a
              first-timer's single primary path and the label is where "it
              does events as well" arrives earliest. The two sample cards
              below still teach the difference; the create form's own toggle
              is where it's chosen. */}
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              href="/trips/new"
              className="inline-flex items-center gap-2 rounded-full bg-pine px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-pine-deep"
            >
              <span aria-hidden="true">+</span> Create a trip or event
            </Link>
            <Link
              href="/dinners/new"
              className="text-[14px] font-medium text-pine underline underline-offset-2"
            >
              Plan a dinner
            </Link>
          </div>

          <div className="mt-7 flex items-center gap-2">
            <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
          </div>

          <p className="mt-4 text-[13.5px] text-muted">
            Not sure yet? Have a poke at a ready-made one — it&apos;s real,
            and you can delete it whenever.
          </p>

          {/* Both samples as peers: the empty home can't know whether someone
              came for a trip or an event, and the two teach different halves —
              the trip has the night-before and multi-day beats a single day
              can't. */}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <SampleCard
              icon={<TentIcon className="h-6 w-6" />}
              title="Lake District camping"
              bullets={[
                {
                  icon: <UsersIcon className="h-4 w-4" />,
                  lead: "Two households",
                  rest: "a list for your side, a list for theirs, and one shared by everyone.",
                },
                {
                  icon: <ClipboardCheckIcon className="h-4 w-4" />,
                  lead: "Coverage, not ticks",
                  rest: "“need 3, two covered”, and an offer nobody’s taken up yet.",
                },
                {
                  icon: <MoonIcon className="h-4 w-4" />,
                  lead: "The night before",
                  rest: "a flat lantern and the things you can’t pack until you leave.",
                },
              ]}
              action={createDemoTripAction}
              cta="Explore the sample trip"
            />
            <SampleCard
              icon={<FlameIcon className="h-6 w-6" />}
              title="Backyard barbecue"
              bullets={[
                {
                  icon: <UsersIcon className="h-4 w-4" />,
                  lead: "Two households",
                  rest: "everyone brings their own list, plus one the group shares.",
                },
                {
                  icon: <ClipboardCheckIcon className="h-4 w-4" />,
                  lead: "Gaps, not guesswork",
                  rest: "“need 6 chairs, four covered”, and a spare gazebo on offer.",
                },
                {
                  icon: <BagIcon className="h-4 w-4" />,
                  lead: "Grab on the way out",
                  rest: "the ice, the salad, and a speaker that needs charging.",
                },
              ]}
              action={createDemoEventAction}
              cta="Explore the sample event"
            />
            <SampleCard
              icon={<UsersIcon className="h-6 w-6" />}
              title="Friendsgiving at Maya's"
              bullets={[
                {
                  lead: "Who's coming",
                  rest: "confirmed and probably, counted separately.",
                },
                {
                  lead: "Courses, not a checklist",
                  rest: "mains, sides and puddings against the headcount.",
                },
                {
                  lead: "A spare doesn't fill a gap",
                  rest: "and a proposal waits until someone takes it on.",
                },
              ]}
              action={createDemoDinnerAction}
              cta="Explore the sample dinner"
            />
          </div>

          <div className="mt-7 flex items-center gap-2">
            <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
          </div>

          {/* An invite link drops you straight into a specific trip, so
              anyone reaching this empty-account screen almost certainly
              didn't arrive that way — this is the other door in: the short
              invite code (AGENTS.md, "A second door: the short invite
              code"). join/page.tsx's own /join?code= flow does the actual
              preview/sign-in/rate-limiting work; this just links into it. */}
          <div className="mt-4">
            <p className="text-[13px] text-muted">
              Got a trip or event code? Two letters, three numbers.
            </p>
            <InviteCodeEntry />
          </div>
        </div>
      ) : (
        /* Next up: one gathering leads the page, and the rest return
           underneath as a lighter ruled list. Both captions are skipped when
           there's nothing under them — an account whose gatherings have all
           finished drops straight to Past rather than opening an empty
           section, and samples never appear here at all. */
        focal && (
          <>
            {/* A bare caption, not SectionHeader: the focal field opens on a
                2px pine rule of its own, and a caption rule immediately above
                it would read as a doubled line. */}
            <h2 className="stencil mt-9 mb-2.5 text-faint">Next up</h2>
            <FocalGathering {...focal} weather={focalWeather} />

            {rest.length > 0 && (
              <>
                {/* Movement-sized air after the focal field, then the
                    ordinary section step down to its rows. */}
                <div className="mt-10">
                  <SectionHeader title="After that" />
                </div>
                {/* No top rule: the caption's own hairline already opens
                    the section, and each row closes itself. */}
                <ul className="mt-2.5">
                  {rest.map((s) => (
                    <TripCard key={s.trip.id} {...s} />
                  ))}
                </ul>
              </>
            )}
          </>
        )
      )}

      {/* The other door in: someone else's invite code. Not just for an empty
          account — a second (or fifth) gathering is just as likely to arrive
          this way as the first (F5). Same inline field as the empty state, so
          there's one grammar for "got a code?" everywhere it's offered. */}
      {!showFirstTimer && (
        <div className="mt-10">
          <p className="text-[13px] text-muted">
            Got a trip or event code? Two letters, three numbers.
          </p>
          <InviteCodeEntry />
        </div>
      )}

      {/* Past sits below the plans and the join-code utility on purpose:
          neither the current plan nor the way in should live beneath a
          dimmed archive that only grows over time. */}
      {past.length > 0 && (
        <>
          <div className="mt-9 flex items-center gap-2">
            <h2 className="stencil text-faint">Past</h2>
            <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
          </div>
          <ul className="mt-3 opacity-75">
            {past.map((s) => (
              <TripCard key={s.trip.id} {...s} past />
            ))}
          </ul>
        </>
      )}

      {/* Samples live here and nowhere else in the index, from the first day
          of an account onward. Closed by default once an account has a
          couple of gatherings of its own — still one tap away, never
          competing with the account's own plans. Open by default below that
          (captain decision, 2026-08-05): with fewer than 2 real gatherings,
          this row is the only place a sample's live coverage actually shows,
          which the teaching cards above can't do, so it shouldn't hide
          behind a tap on a mostly-empty account. */}
      {collapsedSamples.length > 0 && (
        /* The first-timer branch above is a reading movement and keeps the
           ordinary app measure even where the page canvas widens, so this
           caption keeps it too — otherwise its rule runs on past the last
           thing above it with nothing to align to. */
        <details
          className={`mt-9 group${showFirstTimer ? " max-w-2xl" : ""}`}
          open={realGatheringsCount < 2 || undefined}
        >
          <summary className="stencil flex cursor-pointer list-none items-center gap-2 text-faint">
            <span className="transition-transform group-open:rotate-90">
              ▸
            </span>
            Samples ({collapsedSamples.length})
            <span className="h-px flex-1 bg-hairline" aria-hidden="true" />
          </summary>
          <ul className="mt-3 opacity-75">
            {collapsedSamples.map((s) => (
              <TripCard key={s.trip.id} {...s} />
            ))}
          </ul>
        </details>
      )}

      <PageFooter trust legal />
      </main>
    </>
  );
}

/** One of the two empty-state samples: a titled card of teaching beats and a
 *  quiet link that builds it. Both kinds share this chrome; only the words
 *  differ. The lead-in sentence above the card pair carries the shared
 *  reassurance ("it's real, and you can delete it whenever") that used to be
 *  a per-card caption. */
function SampleCard({
  icon,
  title,
  bullets,
  action,
  cta,
}: {
  /** A larger glyph evocative of the sample's kind — camping vs. a single-day event. */
  icon: React.ReactNode;
  title: string;
  bullets: { icon?: React.ReactNode; lead: string; rest: string }[];
  action: () => Promise<void>;
  cta: string;
}) {
  return (
    <div className="flex h-full flex-col rounded-xl border border-dashed border-hairline-strong bg-surface/60 p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pine-soft text-pine-deep">
          {icon}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="stencil rounded-full bg-pine-soft px-2 py-0.5 text-pine-deep">
            Sample
          </span>
          <span className="text-[15px] font-semibold text-ink">{title}</span>
        </div>
      </div>
      {/* flex-1 so the bullets can grow to whatever height their own copy
          needs and the CTA below still lands at the same baseline as the
          other card in the row (mt-auto), instead of wherever this card's
          own content happens to end. */}
      <ul className="mt-3 flex flex-1 flex-col gap-1.5 text-[13px] text-muted">
        {bullets.map(({ icon: bulletIcon, lead, rest }) => (
          <li key={lead} className="flex gap-1.5">
            {bulletIcon && (
              <span className="mt-0.5 shrink-0 text-pine-deep" aria-hidden="true">
                {bulletIcon}
              </span>
            )}
            <span>
              <b className="font-semibold text-ink">{lead}</b> — {rest}
            </span>
          </li>
        ))}
      </ul>
      <form action={action} className="mt-auto pt-3">
        <button
          type="submit"
          className="text-[13.5px] font-medium text-pine underline underline-offset-2 transition-colors hover:text-pine-deep"
        >
          {cta} <span aria-hidden="true">→</span>
        </button>
      </form>
    </div>
  );
}

/**
 * Inside this many days, the third row's question shifts from "is this
 * covered?" to "what's actually still to do" (F1/rec A) — near enough that
 * to-buy/to-charge/pack-last residue is worth naming, far enough that it
 * isn't noise for a trip three weeks out.
 */
const NEAR_DEPARTURE_DAYS = 7;

/**
 * Everything the index knows about one gathering. `FocalGathering` and
 * `TripCard` are two weights of the same row, so they share this shape and
 * the derivation below — the difference between them is scale and air, never
 * which facts survive.
 */
interface GatheringSummary {
  trip: Trip;
  members: { id: string; display_name: string; avatar_color?: string | null }[];
  stats: ReturnType<typeof listStats>;
  phase: ReturnType<typeof tripPhase>;
  isGroupTrip: boolean;
  residue: ReturnType<typeof residueStats>;
  yours: number;
  unreturnedGear: number;
  /** The viewer's own member row on this gathering, for "You" in the
   *  who's-coming line and for keeping the viewer out of the narrative's
   *  "somebody's got it" half. */
  currentMemberId: string | null;
  /** Only the focal renders this; see `focalNarrative`. */
  narrative: NarrativeSegment[] | null;
}

/**
 * The derived facts both weights render. Kept in one place so the focal
 * gathering can't quietly say something the lighter row doesn't, or drop
 * something the lighter row still shows.
 */
function gatheringFacts({
  trip,
  members,
  stats,
  phase,
  isGroupTrip,
  residue,
}: GatheringSummary) {
  // An auto name always contains the location by construction, so we know
  // rather than guess. For a name someone typed we still check, in case they
  // named it after the place themselves.
  const showLocation = Boolean(
    trip.location &&
      !trip.name_is_auto &&
      !trip.name.toLowerCase().includes(trip.location.toLowerCase()),
  );
  // Vague dates (month/year precision) never earn a countdown, so they never
  // earn the near-departure residue treatment either — "2 to buy" would
  // overclaim precision the trip doesn't have.
  const isNearDeparture =
    phase === "upcoming" &&
    trip.date_precision === "day" &&
    trip.start_date !== null &&
    daysUntil(trip.start_date) <= NEAR_DEPARTURE_DAYS;

  return {
    // Avatars follow bodies (anyone else on the trip is worth showing);
    // coverage vocabulary follows packers (`isGroupTrip`). Deliberately two
    // different questions — see AGENTS.md, "Group-ness counts packers".
    isGroup: members.length > 1,
    dates: formatTripDates(trip.start_date, trip.end_date, trip.date_precision),
    provisional: datesAreProvisional(trip.date_precision),
    showLocation,
    leave:
      phase === "upcoming"
        ? leaveLabel(trip.start_date, trip.end_date, trip.date_precision)
        : null,
    isNearDeparture,
    residueParts: [
      residue.toBuy > 0 && `${residue.toBuy} to buy`,
      residue.needsCharge > 0 && `${residue.needsCharge} to charge`,
      residue.packLast > 0 && `${residue.packLast} pack-last`,
    ].filter(Boolean) as string[],
    sharedOrSoloProgress: progressCount(stats, isGroupTrip),
    progressCopy: progressLabel(stats, {
      isGroupView: isGroupTrip,
      soloVerb: vocab(trip.kind).packedAdj,
    }),
    progressUnit: progressWord(isGroupTrip, vocab(trip.kind).packedAdj),
  };
}

/**
 * The kind glyph, with the word itself carried for screen readers.
 *
 * Inline-flow rather than a flex child on purpose: a name long enough to
 * wrap has to break *around* the glyph, not push it onto a line of its own.
 */
function KindMark({
  trip,
  className,
  decorative = false,
}: {
  trip: Trip;
  className: string;
  /** True where the kind is already written out in visible text nearby. */
  decorative?: boolean;
}) {
  const label = vocab(trip.kind).Noun;
  return (
    <span
      className={`mr-2 inline-flex shrink-0 items-center align-baseline text-faint ${className}`}
      title={label}
      aria-hidden={decorative || undefined}
    >
      {trip.kind === "event" ? (
        <EventIcon className="h-full w-full" />
      ) : (
        <TripIcon className="h-full w-full" />
      )}
      {!decorative && <span className="sr-only">{label}</span>}
    </span>
  );
}

/**
 * The pine "Sample" pill both weights share. Also inline: at 390px it used
 * to be a `shrink-0` child of a truncating line, so the line's own overflow
 * clipped it mid-word ("SAMPL"). It now wraps with the name instead.
 */
function SampleBadge() {
  return (
    <span className="stencil ml-2 inline-flex shrink-0 whitespace-nowrap rounded-full bg-pine-soft px-2 py-0.5 align-middle text-pine-deep">
      Sample
    </span>
  );
}

/**
 * Whether `GapSignal` has anything to say, so a caller can skip the row that
 * would otherwise hold it and leave dead space behind.
 */
function gapSignalPresent({
  stats,
  phase,
  isGroupTrip,
  residue,
}: Pick<GatheringSummary, "stats" | "phase" | "isGroupTrip" | "residue">): boolean {
  return phase === "current" ? residue.packLast > 0 : isGroupTrip && stats.gaps > 0;
}

/**
 * The amber coordination chip: how much of the shared plan still needs a
 * person. Group-only vocabulary, and the two states stay textually distinct
 * — "nothing claimed yet" is a quiet fact rather than a chip, because an
 * untouched plan isn't a gap anyone has failed to close yet.
 */
function GapSignal({
  stats,
  phase,
  isGroupTrip,
  residue,
}: Pick<GatheringSummary, "stats" | "phase" | "isGroupTrip" | "residue">) {
  if (phase === "current") {
    // On departure morning "who's covered" stops being the live question.
    return residue.packLast > 0 ? (
      <span className="inline-flex shrink-0 rounded-full bg-amber-soft px-2.5 py-1 text-[12px] font-semibold text-amber-deep">
        {residue.packLast} in the grab-on-the-way-out pile
      </span>
    ) : null;
  }
  if (!isGroupTrip || stats.gaps === 0) return null;
  if (stats.gaps === stats.total) {
    return (
      <span className="shrink-0 text-[12px] text-faint">nothing claimed yet</span>
    );
  }
  return (
    <span className="inline-flex shrink-0 rounded-full bg-amber-soft px-2.5 py-1 text-[12px] font-semibold text-amber-deep">
      {stats.gaps} still need{stats.gaps === 1 ? "s" : ""} someone
    </span>
  );
}

/**
 * "Next up": the one gathering that leads the page.
 *
 * The calibrated composition (Next Up · Room to Arrive · Quiet Coordination ·
 * Ruled Field) asks for a spacious focal gathering drawn *on* the page rather
 * than lifted above it — so this is white list material opened by a pine rule
 * and closed by a hairline, square and shadowless, with no radius anywhere on
 * the field itself.
 *
 * It answers three quiet questions in three columns: when and what is it, how
 * is the shared plan doing, and what's left for me. Every fact is one
 * `TripCard` also renders — this is the same row at a different scale, not a
 * different row.
 */
function FocalGathering({
  weather,
  ...summary
}: GatheringSummary & { weather: TripWeather | null }) {
  const {
    trip,
    members,
    stats,
    phase,
    isGroupTrip,
    residue,
    yours,
    currentMemberId,
    narrative,
  } = summary;
  const {
    isGroup,
    provisional,
    showLocation,
    leave,
    isNearDeparture,
    residueParts,
    sharedOrSoloProgress,
    progressUnit,
  } = gatheringFacts(summary);
  // The same span formatTripDates renders, split so the panel can set the
  // day at a different size. Month/year precision has no single day to
  // enlarge and collapses to one line.
  const when = focalDateParts(
    trip.start_date,
    trip.end_date,
    trip.date_precision,
  );
  const time = formatTimeOfDay(trip.start_time);
  const v = vocab(trip.kind);
  const coming = comingLine(members, currentMemberId);

  // The practical, do-it-yourself half, as one line rather than two: what's
  // on the viewer's own plate first, then the near-departure residue. Both
  // conditions are exactly the ones `TripCard` uses, so neither weight can
  // lose a fact the other still shows.
  const practical = [
    isGroupTrip && yours > 0 ? `${yours} of yours still to pack` : null,
    ...(isNearDeparture ? residueParts : []),
  ].filter(Boolean) as string[];

  // The right-hand rail is the destination: where it is, and what it'll be
  // like when you get there. Both hang off the postcode, so with no postcode
  // there is no rail and the field drops cleanly to two columns.
  const showRail = Boolean(trip.postcode);

  return (
    <div
      className={`border-t-2 border-t-pine border-b border-b-hairline-strong bg-surface ${
        // The happening-now accent keeps its own green left rule: pine opens
        // the focal because it's the page's subject, green says what state
        // it's in. The two mean different things and both are true.
        phase === "current" ? "border-l-2 border-l-ok" : ""
      }`}
    >
      {/* Not one field-wide `<Link>` any more: the living focal carries its
          own real links — the primary action, Directions, the name — and an
          anchor can't nest inside an anchor (the same constraint that keeps
          `ItemRow`'s tick control a sibling of its row link). So the field
          is a plain container and the things that go somewhere say so. */}
      <div
        className={`py-6 lg:gap-x-7 lg:py-7 ${
          showRail
            ? "lg:grid lg:grid-cols-[164px_minmax(0,1fr)_236px]"
            : "lg:grid lg:grid-cols-[164px_minmax(0,1fr)]"
        } ${
          // The happening-now rule takes 2px of the field's own width, so
          // the inset drops by 2px to keep this content on exactly the same
          // vertical as every later row — the same compensation TripCard
          // makes for its own left rule.
          phase === "current"
            ? "pl-[18px] pr-5 sm:pl-[22px] sm:pr-6 lg:pl-[26px] lg:pr-7"
            : "px-5 sm:px-6 lg:px-7"
        }`}
      >
        {/* When is it? A left column on wide screens, one line above the
            name on narrow ones. */}
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-hairline pb-3.5 lg:block lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
          {when.weekday && (
            <p className="stencil text-faint lg:mb-2">{when.weekday}</p>
          )}
          {/* The date numeral is working state, not the gathering's name.
              It stays in Hanken; the Newsreader name beside it is the one
              display step in this row. */}
          {when.day && (
            <p className="text-[19px] font-semibold leading-none tabular-nums text-ink lg:text-[42px] lg:tracking-tight">
              {when.day}
            </p>
          )}
          <p className="text-[12.5px] text-muted lg:mt-2">
            {when.detail ?? "No dates yet"}
            {time && <span> · {time}</span>}
            {provisional && <span className="text-faint"> · dates TBC</span>}
          </p>
          {/* The countdown, promoted from a line of amber text to a chip so
              the one genuinely time-sensitive fact on the page reads at a
              glance. Same phrase `leaveLabel` already returned — computed
              on the server, never a ticking client-side clock, so it costs
              the no-JS invariant nothing. Amber while it's still coming,
              green once it's actually happening. Radius here is a pill, the
              one shape the Kit List keeps it for; the field itself stays
              square. */}
          {leave && (
            <p className="lg:mt-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-soft px-2.5 py-1 text-[12px] font-semibold text-amber-deep">
                <ClockIcon className="h-3.5 w-3.5" />
                {leave}
              </span>
            </p>
          )}
          {phase === "current" && (
            <p className="lg:mt-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-2.5 py-1 text-[12px] font-semibold text-ok-deep">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-ok-deep"
                  aria-hidden="true"
                />
                happening now
              </span>
            </p>
          )}
        </div>

        {/* What is it, who's coming, and how is the shared plan doing? */}
        <div className="mt-5 min-w-0 lg:mt-0">
          <h3 className="font-display text-[clamp(22px,1.9vw,28px)] font-bold leading-tight break-words text-ink">
            <KindMark trip={trip} className="h-[18px] w-[18px]" decorative />
            <Link
              href={`/trips/${trip.id}`}
              className="transition-colors hover:text-pine"
            >
              {trip.name}
            </Link>
            {trip.is_demo && <SampleBadge />}
          </h3>
          <p className="mt-1.5 text-[13px] text-muted">
            {/* Only when the name doesn't already say it — an auto-named
                trip is usually "Lake District camping 2027" already. */}
            {showLocation && <span className="text-ink">{trip.location} · </span>}
            {v.Noun}
          </p>

          {/* Who's coming — the cluster still holds every name behind a tap
              (and reads them out to a screen reader), so the words beside it
              are the glanceable half rather than a second copy of the same
              control. */}
          {isGroup && (
            <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <AvatarCluster members={members} size="md" />
              {coming && <p className="text-[12.5px] text-muted">{coming}</p>}
            </div>
          )}

          {stats.total > 0 && (
            <div className="mt-5 lg:max-w-md">
              {/* Same fact the lighter row states as "11 / 15 covered",
                  set larger. Sans, not the display face — coverage is
                  working state rather than a named place. */}
              <p className="flex flex-wrap items-baseline gap-x-2 leading-none">
                <span className="text-[26px] font-semibold tabular-nums tracking-tight text-ink">
                  {sharedOrSoloProgress} / {stats.total}
                </span>
                <span className="text-[12px] font-medium text-muted">
                  {progressUnit}
                </span>
              </p>
              {/* The pulse: covered and still-open in one bar, so the amber
                  chip below has something to point at rather than being the
                  only place the gap exists. Same two numbers, no new maths —
                  and the lighter "After that" rows keep the plain single-fill
                  bar, since subordination here is weight, not facts. */}
              <div className="mt-2.5">
                <ProgressBar
                  done={sharedOrSoloProgress}
                  total={stats.total}
                  gaps={
                    // A plan nobody has started is not a bar of open gaps —
                    // it's an empty track, the same quiet fact `GapSignal`
                    // deliberately states in words rather than a chip.
                    isGroupTrip && stats.gaps < stats.total ? stats.gaps : 0
                  }
                />
              </div>
              {/* The gap is stated once, here, beside the coverage it
                  qualifies — not a second headline elsewhere on the field.
                  "across the group" keeps shared state textually distinct
                  from the viewer's own count below. */}
              {gapSignalPresent({ stats, phase, isGroupTrip, residue }) && (
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[12px] text-muted">
                  <GapSignal
                    stats={stats}
                    phase={phase}
                    isGroupTrip={isGroupTrip}
                    residue={residue}
                  />
                  {/* Only after the chip form. "nothing claimed yet across
                      the group" reads as one broken sentence. */}
                  {phase !== "current" && stats.gaps !== stats.total && (
                    <span>across the group</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* The one concrete sentence: which thing somebody's actually got,
              and which thing is still sitting there. `text-pretty` rather
              than a reworded line or a widened measure — the copy is the
              brand asset, the wrap is the thing to fix. */}
          {narrative && (
            <p className="mt-4 max-w-2xl text-pretty text-[14px] leading-relaxed text-ink">
              {narrative.map((segment, i) =>
                segment.tone === "gap" ? (
                  <span key={i} className="font-medium text-amber-deep">
                    {segment.text}
                  </span>
                ) : (
                  <span key={i}>{segment.text}</span>
                ),
              )}
            </p>
          )}

          {/* Personal readiness stays its own quiet line, deliberately not
              folded into the sentence above: one nudge about your own bag is
              descriptive, two starts to nag. */}
          {practical.length > 0 && (
            <p className="mt-2 text-pretty text-[12.5px] text-muted">
              {practical.join(" · ")}
            </p>
          )}

          <Link
            href={`/trips/${trip.id}`}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-pine px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-pine-deep"
          >
            Open the {v.noun} <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>

        {/* Where it is and what it'll be like: the two facts a postcode
            already earns elsewhere in the app (the trip header's Directions
            link, its weather strip), brought forward to the one gathering
            that's actually next. */}
        {showRail && (
          <div className="mt-7 border-t border-hairline pt-5 lg:mt-0 lg:border-t-0 lg:pt-0">
            <StaticMap postcode={trip.postcode!} />
            <p className="mt-2 text-[12px] text-muted">
              {trip.location && <span>{trip.location} · </span>}
              <span className="tabular-nums">{trip.postcode}</span>
              {" · "}
              <a
                href={mapsDirectionsUrl(trip.postcode!)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-pine underline-offset-2 hover:underline"
              >
                Directions
              </a>
            </p>
            {weather && <WeatherStrip weather={weather} />}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A later gathering: the same facts as the focal one, at the lighter weight
 * the "After that" list (and Past, and the collapsed samples) reads at.
 *
 * Subordination is scale and spacing, never fewer coordination facts. Below
 * `lg` it's a vertical sequence — name, dates, coverage, then people beside
 * the gap state — which is also what keeps the name, Sample badge and avatar
 * cluster from ever competing for the same line at 390px.
 */
function TripCard({ past = false, ...summary }: GatheringSummary & { past?: boolean }) {
  const { trip, members, stats, phase, isGroupTrip, residue, yours, unreturnedGear } =
    summary;
  const {
    isGroup,
    dates,
    provisional,
    showLocation,
    leave,
    isNearDeparture,
    residueParts,
    sharedOrSoloProgress,
    progressCopy,
  } = gatheringFacts(summary);
  const showProgress = !past && stats.total > 0;
  const showPeople =
    isGroup ||
    (showProgress && gapSignalPresent({ stats, phase, isGroupTrip, residue }));

  return (
    <li>
      <Link
        href={`/trips/${trip.id}`}
        /* Kit List: a card becomes a ruled entry. The box, radius and white
           fill go; a hairline divides one trip from the next, and the
           happening-now accent becomes a left rule in the margin rather
           than a differently-coloured box outline. */
        /* At `lg` the inset matches the focal field's own padding, so a
           later row's name starts on the same vertical as the focal's date
           column and its right-hand signal ends on the same edge. The three
           columns are fixed rather than content-sized: each row is its own
           grid, so an `auto` track would let one row's progress block start
           at a different x from the next one's. */
        className={`block border-b border-hairline py-4 pl-4 pr-1 transition-colors hover:bg-surface sm:pl-5 lg:grid lg:grid-cols-[minmax(0,1fr)_248px_180px] lg:items-center lg:gap-x-7 lg:pl-7 lg:pr-7 ${
          phase === "current"
            ? "border-l-2 border-l-ok pl-3.5 sm:pl-4.5 lg:pl-[26px]"
            : ""
        }`}
      >
        <div className="min-w-0">
          {/* A gathering's name is the one string on this screen worth
              setting in the display face. It wraps rather than truncating:
              at 390px a `shrink-0` Sample badge inside a truncating line was
              clipped by the line's own overflow. */}
          <p className="font-display text-[20px] font-bold break-words text-ink">
            <KindMark trip={trip} className="h-4 w-4" />
            {trip.name}
            {trip.is_demo && <SampleBadge />}
          </p>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {/* Only when the name doesn't already say it — an auto-named
                trip is usually "Lake District camping 2027" already. */}
            {showLocation && <span className="text-ink">{trip.location} · </span>}
            {dates ?? "No dates yet"}
            {trip.start_time && <span> · {formatTimeOfDay(trip.start_time)}</span>}
            {provisional && <span className="text-faint"> · dates TBC</span>}
            {leave && <span className="text-amber-deep"> · {leave}</span>}
            {phase === "current" && (
              <span className="font-medium text-ok-deep"> · happening now</span>
            )}
            {/* The one loose-end fact worth surfacing after a trip ends —
                gear still in someone's boot — replacing the old static
                "Save any list as a template" line, which said the same
                thing on every past card forever (F4). A clean past trip
                gets nothing extra, same as today. */}
            {past && unreturnedGear > 0 && (
              <span>
                {" "}
                · {unreturnedGear} thing{unreturnedGear === 1 ? "" : "s"} still to
                hand back
              </span>
            )}
          </p>
        </div>

        {(showProgress || (!past && isGroupTrip && yours > 0)) && (
          <div className="mt-3 lg:mt-0">
            {showProgress && (
              <>
                <p className="font-mono text-[11px] tabular-nums text-muted">
                  {progressCopy}
                </p>
                <div className="mt-1">
                  <ProgressBar done={sharedOrSoloProgress} total={stats.total} />
                </div>
                {isNearDeparture && residueParts.length > 0 && (
                  <p className="mt-1.5 text-[12px] text-muted">
                    {residueParts.join(" · ")}
                  </p>
                )}
              </>
            )}
            {/* Personal readiness is the viewer's own private packing fact,
                deliberately separate from the shared coverage line above. */}
            {!past && isGroupTrip && yours > 0 && (
              <p className="mt-1 text-[12px] text-muted">
                {yours} of yours still to pack
              </p>
            )}
          </div>
        )}

        {showPeople && (
          <div className="mt-3 flex items-center justify-between gap-3 lg:mt-0 lg:flex-col lg:items-end lg:gap-2">
            {isGroup && <AvatarCluster members={members} size="sm" align="right-on-wide" />}
            {showProgress && (
              <GapSignal
                stats={stats}
                phase={phase}
                isGroupTrip={isGroupTrip}
                residue={residue}
              />
            )}
          </div>
        )}
      </Link>
      {/* Deliberately sparse (F-10): a quiet deep link to the existing clone
          form at the foot of the trip page, not a new form here. */}
      {past && (
        <Link
          href={`/trips/${trip.id}#clone-trip`}
          className="block pb-3 pl-4 text-[12px] text-faint hover:text-muted hover:underline sm:pl-5"
        >
          Start next year&rsquo;s
        </Link>
      )}
    </li>
  );
}
