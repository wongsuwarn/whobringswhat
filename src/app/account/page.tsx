import Link from "next/link";
import { redirect } from "next/navigation";
import type { ComponentType } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  getMyTripMemberships,
  getTripsBlockingAccountDeletion,
} from "@/lib/data/trips";
import {
  getMyAvatarColor,
  getMyLifetimeStats,
  getMyProfile,
} from "@/lib/data/account";
import { isFounder } from "@/lib/ops/founder";
import { AppHeader } from "@/components/AppHeader";
import { AccountAppearanceForms } from "@/components/AccountAppearanceForms";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PageFooter } from "@/components/PageFooter";
import { SectionHeader } from "@/components/SectionHeader";
import { UMBRELLA_NOUN, vocab } from "@/lib/vocab";
import { ACCOUNT_NAVIGATION_DESTINATIONS } from "@/lib/navigation";
import {
  BagIcon,
  CalendarIcon,
  ClipboardCheckIcon,
  GiftIcon,
} from "@/components/icons";
import type { TripKind } from "@/types/models";
import { signOut } from "../login/actions";
import {
  deleteAccountAction,
  setMyColorAction,
  setPreferredNameAction,
} from "./actions";

/**
 * The account page /trust promises exists: an email, a sign-out, and a real
 * "delete my account" — not just a support-ticket address. The blocking
 * check runs eagerly here, before the button even renders, so the door is
 * visibly shut rather than opening onto an error — see 0023 for why an
 * owned trip someone else has joined blocks deletion at all.
 */

/**
 * A single-value KPI tile. Label sits above the value in its own row (not
 * inline beside it) so a two-line label — "Items brought" wraps at
 * in-between widths — never glues the value to its last line; the value's
 * own row simply grows to fit whatever the label needs.
 */
function KpiTile({
  label,
  value,
  isNew,
  icon: Icon,
}: {
  label: string;
  value: number;
  isNew?: boolean;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <div
      className={`relative flex flex-col items-center justify-center gap-1.5 rounded-xl border bg-canvas px-3 py-4 text-center ${
        isNew ? "border-pine" : "border-hairline"
      }`}
    >
      {isNew && (
        <span className="stencil absolute -top-2 right-2.5 rounded-full bg-pine px-1.5 py-0.5 text-[8.5px] text-white">
          New
        </span>
      )}
      <Icon className="h-12 w-12 text-muted" />
      <span className="stencil text-muted">{label}</span>
      <span className="text-[26px] font-bold tabular-nums text-pine">
        {value}
      </span>
    </div>
  );
}

/** Zero-state tile: same shape as {@link KpiTile}, dimmed, always reading 0. */
function GhostTile({
  label,
  icon: Icon,
}: {
  label: string;
  icon: ComponentType<{ className?: string }>;
}) {
  return (
    <div className="rounded-lg border border-dashed border-hairline-strong px-3 py-3.5 text-center">
      <Icon className="mx-auto h-12 w-12 text-faint" />
      <div className="mt-1.5 text-[18px] font-bold text-faint">0</div>
      <div className="stencil mt-0.5 text-faint">{label}</div>
    </div>
  );
}

/** "2 trips and 1 event" — a mixed list can hold both kinds, so counts split by kind. */
function describeByKind(items: { kind: TripKind }[]): string {
  const counts: Record<TripKind, number> = {
    trip: items.filter((i) => i.kind === "trip").length,
    event: items.filter((i) => i.kind === "event").length,
  };
  return (Object.entries(counts) as [TripKind, number][])
    .filter(([, count]) => count > 0)
    .map(([kind, count]) => `${count} ${count === 1 ? vocab(kind).noun : vocab(kind).nounPlural}`)
    .join(" and ");
}

/**
 * Section air (Kit List composition, same tiers as `(tabs)/page.tsx`'s own
 * `AIR`): the page's stacked settings sections stay evenly spaced.
 */
const AIR = {
  section: "mt-8",
} as const;

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; confirm?: string }>;
}) {
  const { error, confirm } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Faccount");

  const [memberships, blocking, profile, myColor, stats] = await Promise.all([
    getMyTripMemberships(supabase, user.id),
    getTripsBlockingAccountDeletion(supabase),
    getMyProfile(supabase),
    getMyAvatarColor(supabase, user.id),
    getMyLifetimeStats(supabase),
  ]);

  const blockingIds = new Set(blocking.map((t) => t.id));
  const ownedTrips = memberships.filter((m) => m.role === "owner");
  const tripsToDelete = ownedTrips.filter((m) => !blockingIds.has(m.trip_id));
  const memberTrips = memberships.filter((m) => m.role !== "owner");
  const canDelete = blocking.length === 0;
  const confirmingDelete = confirm === "delete-account" && canDelete;

  const deleteConsequences = [
    tripsToDelete.length > 0
      ? `${describeByKind(tripsToDelete)} you own — ${tripsToDelete.map((t) => t.trip_name).join(", ")} — ${tripsToDelete.length === 1 ? "goes" : "go"} with it.`
      : "",
    memberTrips.length > 0
      ? ` You'll come off ${describeByKind(memberTrips)} you're on, and anything you'd claimed there opens back up for someone else.`
      : "",
    tripsToDelete.length === 0 && memberTrips.length === 0
      ? `You're not on any ${UMBRELLA_NOUN.toLowerCase()}, so this only closes the account.`
      : "",
  ].join("");

  return (
    <>
      {/* The page canvas takes the dashboard's own frame — the ordinary app
          measure below `lg`, widening to `max-w-6xl` above it — so Account
          opens out on the same left and right verticals as the dashboard
          and How it works rather than sitting inset from them. The header
          width moves with it or its row stops aligning with the content
          beneath. The sections themselves take the widened frame — their
          rules and rows are the same ruled-index shape the dashboard already
          runs at this width — while the prose inside each keeps an ordinary
          reading measure, so opening the frame doesn't stretch a sentence
          past where it reads. */}
      <AppHeader showOps={isFounder(user.email)} width="desktop-wide" />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-2xl px-6 py-12 lg:max-w-6xl"
      >
      <h1 className="text-[26px] font-bold text-ink">Your account</h1>
      <p className="mt-1 text-[13.5px] text-muted">{user.email}</p>

      {error && (
        <p className="mt-6 bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      {/* Reusable gear belongs to this account, so its one navigation home is
          here at every width rather than the global header or a trip's More
          menu. How it works is repeated here only where the mobile header
          hides it. */}
      <section className={AIR.section}>
        <SectionHeader title="More" />
        <nav
          aria-label="Account links"
          className="-mx-3 mt-2 border-b border-hairline"
        >
          {ACCOUNT_NAVIGATION_DESTINATIONS.map((destination) => (
            <Link
              key={destination.href}
              href={destination.href}
              className={`flex items-center gap-3 px-3 py-3 transition-colors hover:bg-pine-soft/30 ${
                destination.visibility === "mobile"
                  ? "border-b border-hairline sm:hidden"
                  : ""
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-ink">
                  {destination.label}
                </span>
                <span className="block text-[12.5px] text-muted">
                  {destination.description}
                </span>
              </span>
              <span aria-hidden="true" className="text-faint">
                &rsaquo;
              </span>
            </Link>
          ))}
        </nav>
      </section>

      {/* The caption's rule takes the frame; the forms and their helper line
          keep the ordinary measure, since a one-line explanation set across
          the whole desktop frame stops reading as a sentence. */}
      <section className={AIR.section}>
        <SectionHeader title="How you appear" />
        <div className="max-w-2xl">
        <AccountAppearanceForms
          initialPreferredName={profile?.preferred_name ?? ""}
          myColor={myColor}
          showColorRow={memberships.length > 0}
          setPreferredNameAction={setPreferredNameAction}
          setMyColorAction={setMyColorAction}
        />
        </div>
      </section>

      {(() => {
        const hasHistory = stats.trips_count + stats.events_count > 0;
        const gatherings = [
          stats.trips_count > 0
            ? `${stats.trips_count} ${stats.trips_count === 1 ? "trip" : "trips"}`
            : null,
          stats.events_count > 0
            ? `${stats.events_count} ${stats.events_count === 1 ? "event" : "events"}`
            : null,
        ]
          .filter(Boolean)
          .join(" · ");

        return (
          <section className={AIR.section}>
            <SectionHeader title="Your track record" />
            {/* The tiles keep their designed proportion rather than
                stretching to the full frame — at 1104px a three-up grid
                turns each tile into a wide, mostly-empty band. */}
            <div className="max-w-3xl">
            {hasHistory ? (
              <>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  <div className="col-span-3 flex items-center justify-between gap-3 rounded-xl border border-hairline bg-canvas px-3.5 py-3">
                    <span className="flex items-center gap-2.5 text-muted">
                      <CalendarIcon className="h-12 w-12" />
                      <span className="stencil">Gatherings</span>
                    </span>
                    <span className="text-[22px] font-bold tabular-nums text-pine">
                      {stats.trips_count + stats.events_count}
                      <span className="ml-1 text-[13px] font-semibold text-muted">
                        {gatherings}
                      </span>
                    </span>
                  </div>
                  <KpiTile
                    label="Items brought"
                    value={stats.items_brought}
                    icon={BagIcon}
                  />
                  <KpiTile
                    label="Spares offered"
                    value={stats.spares_offered}
                    icon={GiftIcon}
                  />
                  <KpiTile
                    label="Asks met"
                    value={stats.asks_met}
                    isNew
                    icon={ClipboardCheckIcon}
                  />
                </div>
                {stats.lent_count > 0 && (
                  <p className="mt-2.5 flex max-w-2xl items-center gap-1.5 text-[12.5px] text-muted">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />
                    {stats.lent_count}{" "}
                    {stats.lent_count === 1 ? "thing" : "things"} lent to
                    other households, and every one came home.
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="mt-3 text-[16px] font-bold text-ink">
                  Starts the moment you pack your first bag.
                </p>
                <p className="mt-1 max-w-[42ch] text-[13.5px] text-muted">
                  Every trip you join, every item you bring — it all adds up
                  here, for you alone to look back on.
                </p>
                <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <GhostTile label="Gatherings" icon={CalendarIcon} />
                  <GhostTile label="Items brought" icon={BagIcon} />
                  <GhostTile label="Spares offered" icon={GiftIcon} />
                  <GhostTile label="Asks met" icon={ClipboardCheckIcon} />
                </div>
              </>
            )}
            <p className="mt-2 text-[12.5px] text-faint">
              Only you see this.
            </p>
            </div>
          </section>
        );
      })()}

      {/*
        Deliberately NOT the app's usual `hover:border-pine hover:text-pine`
        secondary-button idiom: pine is the primary/identity colour (Create a
        trip, the main CTAs), which overstates a low-stakes exit. Signing out
        isn't destructive either — deleting the account is the separate
        `text-danger` control below — so it mustn't read as a warning. Quiet
        at rest, firming to ink on hover, is the same neutral grammar the
        app's other quiet controls use (`text-faint` → `hover:text-ink`).
      */}
      <form action={signOut} className="mt-8 flex">
        <button
          type="submit"
          className="rounded-lg border border-hairline-strong px-4 py-2.5 text-[14px] font-medium text-muted transition-colors hover:border-ink hover:text-ink"
        >
          Sign out
        </button>
      </form>

      <section className="mt-10">
        <SectionHeader title="Delete your account" />

        {blocking.length > 0 ? (
          <>
            <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-muted">
              You own{" "}
              {blocking.length === 1
                ? blocking[0].kind === "event"
                  ? "an event"
                  : "a trip"
                : describeByKind(blocking)}{" "}
              other people have already joined, so deleting your account isn&apos;t
              offered here yet — closing it would take their plans with it. Leave
              it to someone else or delete it first:
            </p>
            <ul className="mt-3 flex flex-col gap-1.5">
              {blocking.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/trips/${t.id}/edit`}
                    className="text-[13.5px] font-medium text-pine underline underline-offset-2"
                  >
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-muted">
              Removes your login and everything that goes with it — the same
              promise as deleting a trip or event, made about the whole account.
            </p>
            <Link
              href="/account?confirm=delete-account"
              className="mt-3 inline-block text-[13.5px] font-medium text-danger underline underline-offset-2"
            >
              Delete my account
            </Link>
          </>
        )}
      </section>

      <PageFooter trust legal />

      {confirmingDelete && (
        <ConfirmDialog
          title="Delete your account?"
          consequences={deleteConsequences}
          confirmLabel="Delete my account"
          cancelHref="/account"
          action={deleteAccountAction}
        >
          {null}
        </ConfirmDialog>
      )}
      </main>
    </>
  );
}
