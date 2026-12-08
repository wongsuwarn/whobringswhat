import Link from "next/link";
import { getTripBundle } from "@/lib/data/bundle";
import { ensureInviteCode } from "@/lib/data/trips";
import { joinCodeAddress } from "@/lib/site";
import {
  datesAreProvisional,
  formatTimeOfDay,
  formatTripDates,
  isSingleDay,
  leaveLabel,
  tripPhase,
} from "@/lib/dates";
import { unreadForTab, unreadThreads } from "@/lib/messages";
import { isFounder } from "@/lib/ops/founder";
import { AppHeader } from "@/components/AppHeader";
import { ArrowLeftIcon } from "@/components/icons";
import { AvatarCluster } from "@/components/Avatar";
import { InviteBox } from "@/components/InviteBox";
import { TripNav } from "@/components/TripNav";
import { TripTitle } from "@/components/TripTitle";
import { WeatherStrip } from "@/components/WeatherStrip";
import { mapsDirectionsUrl } from "@/lib/maps";
import { confirmedHeadcount, probableHeadcount } from "@/lib/dinner";

/**
 * Shared chrome for the four tab pages (Lists, Mine, Meals, People). List
 * detail lives outside this group on purpose — it's a drill-in with its own
 * back row, not a sibling tab.
 *
 * Progressive disclosure starts here: a solo trip gets no tab bar and no
 * people iconography at all — the pages this wraps render as a plain
 * checklist app.
 */
export default async function TripTabsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const {
    supabase,
    user,
    trip,
    lists,
    members,
    packers,
    subgroups,
    asks,
    meals,
    threads,
    currentMember,
    isGroupTrip,
    vocab: v,
    weather,
  } = await getTripBundle(tripId);
  // No trip? Render bare children and let the page's own notFound() raise the
  // 404 — notFound() thrown from a layout doesn't reach the boundary (the
  // page renders blank), and every tab page already guards for it.
  if (!trip) return children;

  // The nav earns its place once there's more than one screen worth visiting:
  // a group trip always, and a solo trip the moment it has a second list to
  // pool a packing-up view across.
  const showNav = isGroupTrip || lists.length > 1;

  // A solo one-list trip has no tab bar: its single list screen *is* the event
  // page, and a tab like People is a drill-in reached from there ("Invite
  // someone"). So back should return to that list, not skip up to the
  // dashboard. A group (or multi-list) trip navigates by tabs, where "← Your
  // trips" up to the dashboard is the right move.
  const soloChecklist = !isGroupTrip && lists.length === 1;
  const backHref = soloChecklist
    ? `/trips/${tripId}/lists/${lists[0].id}`
    : "/";

  const dates = formatTripDates(trip.start_date, trip.end_date, trip.date_precision);
  const leave = leaveLabel(trip.start_date, trip.end_date, trip.date_precision);
  const phase = tripPhase(trip.start_date, trip.end_date, trip.date_precision);
  const provisional = datesAreProvisional(trip.date_precision);

  // Inviting someone is a thought that can arrive on any tab ("Priya should
  // be on this"), not just Lists or People — so this is trip-level chrome,
  // not one tab's content. Gated on membership only, not on isGroupTrip or
  // trip phase: a solo trip's People tab is reached specifically to "invite
  // someone" (see the solo-list screen's pencil), and Reset must stay
  // reachable on a finished trip — a leaked link/code is still leaked after
  // the trip's over. The loud "Invite the others" appeal (as opposed to the
  // quiet link+code+Reset row) is the only part that stands down once the
  // trip has ended — see InviteBox's own `ended` handling.
  const showInviteRow = !!currentMember;
  const inviteCode = showInviteRow
    ? await ensureInviteCode(supabase, trip)
    : null;
  const codeAddress = showInviteRow ? await joinCodeAddress() : "";
  const inviteShareText = `Join ${trip.name}${dates ? `, ${dates}` : ""} — see who's coming and what to ${v.packVerb}.`;
  // Packers only (a dependent never "joins") — how many are still to link an
  // account, and whether the card should still be the loud "Invite the
  // others" moment or has quietened to a plain row.
  const unjoinedPackers = packers.filter((m) => !m.user_id);
  const unlinkedCount = members.filter((m) => !m.user_id).length;

  // The Mine badge is the night-before nudge: your own still-flat chargeables.
  // On a group trip only your own flat items are your problem; solo, every
  // flat item is (there's nobody else to have claimed it).
  const mineBadge =
    currentMember === null
      ? 0
      : lists
          .flatMap((l) => l.items)
          .filter(
            (i) =>
              i.charge_state === "needs_charge" &&
              i.status !== "not_needed" &&
              (!isGroupTrip ||
                i.claims.some((c) => c.trip_member_id === currentMember.id)),
          ).length;

  // The Asks badge nudges you toward open asks someone *else* posted — your own
  // are yours to remember, and counting them would just badge your own voice
  // back at you. Unread replies on asks fold into the same number: a badge
  // means "something here wants you", not one specific kind of thing.
  // Talk badges land on the tab that owns the thing being talked about —
  // items and trip-wide talk on Lists, meals on Meals — so a badge points at
  // where to go rather than at a separate inbox. Never counts your own words.
  //
  // The per-thread breakdown goes to TripNav as well as the totals, because
  // only it can see the query string: a layout gets no searchParams, and the
  // page that marks a thread read does so *after* this layout has already
  // computed its numbers. Without that, opening a thread left the badge
  // stubbornly unchanged until the next navigation, which reads as broken at
  // the one moment the feature is being used.
  const unread = unreadThreads(threads);
  const openAsks = asks.filter((a) => a.status === "open");
  const asksBadge =
    openAsks.filter((a) => a.posted_by !== currentMember?.id).length +
    unreadForTab(unread, "asks");
  const listsBadge = unreadForTab(unread, "lists");
  const mealsBadge = unreadForTab(unread, "meals");

  // The only tab with no gate at all — it showed on a brand-new trip with
  // nothing on it yet, same as every other tab would if they didn't adapt to
  // context. A food plan is opt-in, so the tab earns its place once there's
  // a first meal on it (the Lists tab offers that first nudge); the /meals
  // route and its own empty state stay reachable regardless.
  const hasMeals = meals.length > 0;
  // A single-day event's food is a table of contributions, not a schedule
  // (meals/page.tsx's "dishView") — "Food" fits both without introducing a
  // third word next to "Meals" and "dish".
  const mealsLabel = isSingleDay(trip) && trip.kind === "event" ? "Food" : "Meals";

  const dependents = members.filter((m) => m.is_dependent);
  // Skip it when the trip's name already contains it, which auto-named trips
  // ("Lake District camping 2027") always will.
  const showLocation =
    trip.location &&
    !trip.name_is_auto &&
    !trip.name.toLowerCase().includes(trip.location.toLowerCase());
  const isDinner = trip.is_dinner === true;
  const dinnerHead = isDinner
    ? members.map((member) => ({
        attendance: member.attendance ?? null,
        extraAdults: member.extra_adults ?? 0,
        extraKids: member.extra_kids ?? 0,
        isDependent: member.is_dependent,
      }))
    : [];
  const subline = [
    isDinner && trip.venue ? trip.venue : showLocation ? trip.location : null,
    dates,
    formatTimeOfDay(trip.start_time),
    isDinner ? `${confirmedHeadcount(dinnerHead)} coming` : null,
    isDinner && probableHeadcount(dinnerHead) > 0
      ? `${probableHeadcount(dinnerHead)} probably`
      : null,
    // Every headcount of this kind counts everyone on the trip, dependants
    // included (captain decision, 2026-07-31) — `packers` deliberately
    // excludes them for group-ness/join-progress purposes elsewhere
    // (`isGroupTrip`, `InviteBox`'s "still to join"), but "N people" is a
    // plain headcount, not one of those.
    !isDinner && isGroupTrip ? `${members.length} people` : null,
    !isGroupTrip && dependents.length > 0
      ? `packing for ${dependents.length + 1}`
      : null,
    subgroups.length > 0
      ? `${subgroups.length} household${subgroups.length === 1 ? "" : "s"}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <AppHeader showOps={isFounder(user.email)} />
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 pb-24 pt-6 sm:px-6 sm:pb-16 sm:pt-10">
      {/* A stamp on the document, not a panel. It labels the whole page, so
          it reads as a slug line above the title's own rule — unmissable
          because it's the first thing and it's the only pine on the screen,
          not because it's a filled box. One tap from gone, as before: a
          sample that lingers unlabelled is just confusing data. */}
      {trip.is_demo && (
        <p className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline pb-2.5 text-[12.5px] text-muted">
          <span className="stencil text-pine">Sample</span>
          <span>Made up, so you can have a poke. Nothing here is yours.</span>
          <Link
            href={`/trips/${tripId}/edit?confirm=delete`}
            className="font-medium text-pine underline underline-offset-2 hover:text-pine-deep"
          >
            Delete it
          </Link>
        </p>
      )}

      <header>
        {/* One rule since AppHeader arrived: the header is home, a breadcrumb
            is up-one-level. From a trip there is no level between here and
            home, so the old "← Your trips" link is gone — it pointed at the
            same place as the mark a few pixels above it, and two controls
            doing one job is what had people hunting for the way back in the
            first place. The solo checklist is the exception: its "up" really
            is the list, not home. */}
        <div className="flex items-center justify-between gap-4">
          {soloChecklist ? (
            <Link
              href={backHref}
              className="stencil inline-flex items-center gap-1 text-faint transition-colors hover:text-ink"
            >
              <ArrowLeftIcon className="h-4 w-4" /> {trip.name}
            </Link>
          ) : isDinner ? (
            <span className="stencil text-pine">Dinner</span>
          ) : (
            <span />
          )}
          {isGroupTrip && <AvatarCluster members={members} size="sm" />}
        </div>

        {/* Rename lives on the title itself (a pencil), same as the solo list
            screen. Only a trip member can — the RPC enforces it too. */}
        <TripTitle
          tripId={tripId}
          name={trip.name}
          nameIsAuto={trip.name_is_auto}
          noun={v.noun}
          kind={trip.kind}
          canRename={currentMember !== null}
          linkHome={!showNav}
        />
        <p className="mt-0.5 text-[13px] text-muted">
          {subline || "No dates yet"}
          {provisional && <span className="text-faint"> · dates TBC</span>}
          {leave && phase === "upcoming" && (
            <span className="font-medium text-amber-deep">
              {" "}
              · {provisional ? leave : `${v.startVerb} ${leave}`}
            </span>
          )}
          {leave && phase === "current" && (
            <span className="font-medium text-ok-deep"> · happening now</span>
          )}
          {phase === "past" && <span className="text-faint"> · ended</span>}
          {trip.postcode && (
            <>
              {" · "}
              <a
                href={mapsDirectionsUrl(trip.postcode)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-pine underline-offset-2 hover:underline"
              >
                Directions
              </a>
            </>
          )}
          {(trip.start_date || trip.end_date) && phase !== "past" && (
            <>
              {" · "}
              <a
                href={`/calendar/${trip.share_token}`}
                className="font-medium text-pine underline-offset-2 hover:underline"
              >
                Add to calendar
              </a>
            </>
          )}
        </p>
        {weather && <WeatherStrip weather={weather} />}
        {showInviteRow && (
          <InviteBox
            tripId={tripId}
            tripName={trip.name}
            noun={v.noun}
            shareToken={trip.share_token}
            shareText={inviteShareText}
            inviteCode={inviteCode}
            codeAddress={codeAddress}
            unjoinedCount={unjoinedPackers.length}
            packerCount={packers.length}
            unlinkedCount={unlinkedCount}
            isOwner={currentMember?.role === "owner"}
            ended={phase === "past"}
            isGroupTrip={isGroupTrip}
          />
        )}
      </header>

      {showNav && (
        <TripNav
          tripId={tripId}
          mineBadge={mineBadge}
          asksBadge={asksBadge}
          listsBadge={listsBadge}
          mealsBadge={mealsBadge}
          unreadThreads={unread}
          isGroupTrip={isGroupTrip}
          hasMeals={hasMeals}
          hasOpenAsks={openAsks.length > 0}
          mealsLabel={mealsLabel}
          listCount={lists.length}
          hideMeals={isDinner}
          isDinner={isDinner}
        />
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className={showNav ? "mt-5 sm:mt-6" : "mt-6"}
      >
        {children}
      </main>
      </div>
    </>
  );
}
