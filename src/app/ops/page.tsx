import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppHeader } from "@/components/AppHeader";
import { SectionHeader } from "@/components/SectionHeader";
import {
  daysSince,
  daysToCap,
  formatBytes,
  getActivationFunnel,
  getOpsMetrics,
  getSnapshots,
  snapshotRatioSeries,
  snapshotSeries,
  type ActivationFunnel,
  type OpsMetrics,
  type OpsSnapshot,
} from "@/lib/ops/metrics";
import { isFounder } from "@/lib/ops/founder";
import { getPlatformMetrics } from "@/lib/ops/prometheus";
import { TARGETS } from "@/lib/ops/targets";
import { EyeOffIcon } from "@/components/icons";
import {
  ClockIcon,
  CpuIcon,
  DatabaseIcon,
  FunnelIcon,
  GaugeIcon,
  HardDriveIcon,
  LinkIcon,
  MapPinIcon,
  MoonIcon,
  PlugIcon,
  PulseIcon,
  TargetIcon,
  TrendingUpIcon,
  UsersIcon,
} from "./icons";

/**
 * Mission Control: the founder's gauge cluster. The free tiers this app
 * runs on don't bill overage — they block or pause — so the job here is
 * seeing the cliff edge early, plus the growth numbers that say whether
 * anyone's turning up. Read-only on purpose: this is not an admin mode
 * (there deliberately isn't one), it's instruments.
 *
 * The door is invisible: anyone but the founder gets the same 404 a made-up
 * URL would, signed in or not. FOUNDER_EMAIL unset means everyone gets the
 * 404 — it fails closed.
 */

export const metadata: Metadata = {
  title: "Mission Control",
  robots: { index: false, follow: false },
};

const SUPABASE_DB_LIMIT_BYTES = 500 * 1024 * 1024; // free-tier cap: writes block at it
const AUTO_PAUSE_DAYS = 7; // free projects pause after ~a week without API activity

const SUPABASE_USAGE_URL = "https://supabase.com/dashboard/org/aiupyocvkztdyinwejmg/usage";
const VERCEL_USAGE_URL = "https://vercel.com/dashboard";
const RESEND_URL = "https://resend.com/emails";

/**
 * Connections get a tighter, earlier-warning band than the 70/90 default
 * (captain decision, threshold-tuning): unlike storage, which fills
 * gradually, hitting max_connections is all-or-nothing — the next connection
 * past the ceiling is refused outright and *everything* breaks at once (auth,
 * every RPC, every page render), not just new writes. Watch at 50% gives a
 * founder time to notice a climbing baseline (a leak, a runaway job) well
 * before it's urgent; Act at 75% still leaves headroom below the cliff
 * rather than warning only once the app is already failing.
 */
const CONNECTIONS_BAND: Band = { watch: 50, act: 75 };

/**
 * Standard load-average convention: below core count is fine, above it means
 * more runnable work than CPU to run it. Expressed as a fraction of core
 * count (frac = load1 / numCpus), so watch=100/act=200 map to Normal
 * <numCPUs, Watch numCPUs–2×numCPUs, Act >2×numCPUs.
 */
const LOAD_BAND: Band = { watch: 100, act: 200 };

export default async function OpsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!isFounder(user?.email)) notFound();

  const [metrics, snapshots, platform, funnel] = await Promise.all([
    getOpsMetrics(),
    getSnapshots(),
    getPlatformMetrics(),
    getActivationFunnel(),
  ]);

  const dbDaysToCap = metrics
    ? daysToCap(snapshots, metrics.db_bytes, SUPABASE_DB_LIMIT_BYTES)
    : null;

  return (
    <>
      <AppHeader showOps />
      <main
        id="main-content"
        tabIndex={-1}
        /* Never a flex `gap` here: it would add to every section's own margin
           and flatten the deliberate unevenness back to one rhythm. */
        className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-6 sm:py-14"
      >
        <h1 className="text-[32px] font-bold leading-tight text-ink">
          Mission Control
        </h1>
        <p className="mt-1 text-[13.5px] text-muted">
          How much room is left on the free tiers, and whether anyone&apos;s
          turning up. Nothing on this page changes anything.
        </p>

        <Section icon={<PulseIcon className="h-3.5 w-3.5" />} title="Health">
          {metrics ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <StatCard
                icon={<DatabaseIcon className="h-3.5 w-3.5" />}
                label="Database size"
                value={formatBytes(metrics.db_bytes)}
                detail={
                  dbDaysToCap != null
                    ? `of 500 MB — writes stop at the cap · ~${dbDaysToCap} day${dbDaysToCap === 1 ? "" : "s"} to cap at current rate`
                    : `of 500 MB — writes stop at the cap`
                }
                frac={metrics.db_bytes / SUPABASE_DB_LIMIT_BYTES}
              />
              <StatCard
                icon={<PlugIcon className="h-3.5 w-3.5" />}
                label="Connections"
                value={`${metrics.connections} of ${metrics.max_connections}`}
                detail="live Postgres connections"
                frac={metrics.connections / Math.max(metrics.max_connections, 1)}
                band={CONNECTIONS_BAND}
                series={snapshotSeries(snapshots, (s) => s.connections)}
                trendLabel="daily connection trend"
              />
              <QuietSpellCard
                days={daysSince(metrics.last_activity_at)}
                lastSnapshotDays={snapshots && snapshots.length > 0 ? daysSince(snapshots.at(-1)!.captured_at) : null}
              />
              {platform ? (
                <>
                  {platform.memUsedBytes != null && platform.memTotalBytes != null && (
                    <StatCard
                      icon={<CpuIcon className="h-3.5 w-3.5" />}
                      label="Database memory"
                      value={formatBytes(platform.memUsedBytes)}
                      detail={`of ${formatBytes(platform.memTotalBytes)} in use — rising toward full is normal, the OS caches with whatever's free`}
                      frac={platform.memUsedBytes / platform.memTotalBytes}
                      series={snapshotRatioSeries(
                        snapshots,
                        (s) => s.platform_memory_used_bytes,
                        (s) => s.platform_memory_total_bytes,
                      )}
                      trendLabel="daily memory-use trend"
                    />
                  )}
                  {platform.swapUsedBytes != null && platform.swapTotalBytes != null && (
                    <StatCard
                      icon={<CpuIcon className="h-3.5 w-3.5" />}
                      label="Memory pressure"
                      value={formatBytes(platform.swapUsedBytes)}
                      detail={`of ${formatBytes(platform.swapTotalBytes)} swap in use — the signal that actually means trouble, not raw %-used`}
                      frac={platform.swapUsedBytes / platform.swapTotalBytes}
                      warning={
                        platform.oomKillCount != null && platform.oomKillCount > 0
                          ? `${platform.oomKillCount} kernel OOM-kill${platform.oomKillCount === 1 ? "" : "s"} since boot — investigate`
                          : undefined
                      }
                    />
                  )}
                  {platform.diskUsedBytes != null && platform.diskSizeBytes != null && (
                    <StatCard
                      icon={<HardDriveIcon className="h-3.5 w-3.5" />}
                      label="Database disk"
                      value={formatBytes(platform.diskUsedBytes)}
                      detail={`of ${formatBytes(platform.diskSizeBytes)} on the data disk — a separate, more generous ceiling than the 500 MB write-block cap above, no documented "then what" if it fills`}
                      frac={platform.diskUsedBytes / platform.diskSizeBytes}
                      series={snapshotRatioSeries(
                        snapshots,
                        (s) => s.platform_disk_used_bytes,
                        (s) => s.platform_disk_total_bytes,
                      )}
                      trendLabel="daily disk-use trend"
                    />
                  )}
                  {platform.load1 != null && (
                    <StatCard
                      icon={<GaugeIcon className="h-3.5 w-3.5" />}
                      label="Database load"
                      value={platform.load1.toFixed(2)}
                      detail={
                        platform.numCpus != null
                          ? `1-minute load average, ${platform.numCpus} CPU${platform.numCpus === 1 ? "" : "s"} — below core count is fine`
                          : "1-minute load average — hundredths are idle, whole numbers are busy"
                      }
                      frac={platform.numCpus != null ? platform.load1 / platform.numCpus : undefined}
                      band={LOAD_BAND}
                      series={snapshotSeries(snapshots, (s) => s.platform_load1)}
                      trendLabel="daily load trend"
                    />
                  )}
                </>
              ) : (
                /* Prose, not a stat — so it sits on the paper across the whole
                   gauge grid rather than impersonating a tile in it. */
                <div className="sm:col-span-2">
                  <p className="stencil text-faint">Instance health</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">
                    Platform metrics unreachable. The scrape needs
                    SUPABASE_SERVICE_ROLE_KEY in its newer sb_secret form — the
                    legacy key works for everything else on this page but not
                    this.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              Everything here reads through the service role, and
              SUPABASE_SERVICE_ROLE_KEY isn&apos;t set in this environment. Add it
              to .env.local to see the numbers locally — production has it
              already.
            </p>
          )}
        </Section>

        <Section
          icon={<EyeOffIcon className="h-3.5 w-3.5" />}
          title="What this page can't see"
        >
          <p className={`${AIR.tight} text-[13px] text-muted`}>
            Three meters have no API to read them from here. They still have
            cliffs — check them by hand now and then.
          </p>
          {/* A definition list, not three panels: the thing to go and look at,
              then why and where. Three dashed boxes read as three unrelated
              objects and stacked into three more boxes on a phone. */}
          <RuledColumn>
            {BLIND_SPOTS.map((spot) => (
              <BlindSpotRow key={spot.label} {...spot} />
            ))}
          </RuledColumn>
        </Section>

        {metrics && (
          <>
            <Section
              icon={<TrendingUpIcon className="h-3.5 w-3.5" />}
              title="Growth"
              air={AIR.movement}
            >
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <GrowthCard
                  icon={<UsersIcon className="h-3.5 w-3.5" />}
                  label="Accounts"
                  total={metrics.users_total}
                  detail={`excludes the founder's own and ${metrics.excluded_test_accounts} test account${metrics.excluded_test_accounts === 1 ? "" : "s"}`}
                  weekly={metrics.weekly_signups}
                  series={trendSeries(snapshots, (s) => s.user_count, metrics.weekly_signups)}
                />
                <GrowthCard
                  icon={<MapPinIcon className="h-3.5 w-3.5" />}
                  label="Real trips"
                  total={metrics.trips_real}
                  detail={metrics.trips_demo > 0 ? `plus ${metrics.trips_demo} sample${metrics.trips_demo === 1 ? "" : "s"}` : undefined}
                  weekly={metrics.weekly_trips}
                  series={trendSeries(snapshots, (s) => s.trip_count, metrics.weekly_trips)}
                />
                <GrowthCard
                  icon={<LinkIcon className="h-3.5 w-3.5" />}
                  label="Joins via invite link"
                  total={metrics.invite_joins}
                  weekly={metrics.weekly_joins}
                  series={trendSeries(snapshots, (s) => s.invite_join_count, metrics.weekly_joins)}
                />
                <GrowthCard
                  icon={<ClockIcon className="h-3.5 w-3.5" />}
                  label="Signed in within 30 days"
                  total={metrics.active_30d}
                  detail="a floor, not MAU — long-lived sessions don't re-count, and test accounts are already excluded"
                  series={trendSeries(snapshots, (s) => s.active_30d_count, null)}
                />
              </div>
              <p className="mt-3 text-[12px] text-faint">
                {withSamples(metrics.lists_real, metrics.lists_demo, "lists")} ·{" "}
                {withSamples(metrics.items_real, metrics.items_demo, "items")} ·{" "}
                {withSamples(metrics.claims_real, metrics.claims_demo, "claims")}{" "}
                ·{" "}
                {withSamples(metrics.messages_real, metrics.messages_demo, "messages")}{" "}
                · {withSamples(metrics.asks_real, metrics.asks_demo, "asks")} ·{" "}
                {metrics.gear} gear (not split — no trip_id to split it by)
                {snapshots && snapshots.length < 2 && " — trends start tomorrow, once the daily snapshot has company"}
              </p>
            </Section>

            {funnel && (
              <Section
                icon={<FunnelIcon className="h-3.5 w-3.5" />}
                title="Activation funnel"
              >
                <p className={`${AIR.tight} text-[13px] text-muted`}>
                  Three stages only — nothing in the schema logs a copy-link
                  click or an invite preview, so &quot;invite shared&quot; sits
                  between the first two stages with no number of its own.
                </p>
                <FunnelStages funnel={funnel} />
              </Section>
            )}

            <Section icon={<TargetIcon className="h-3.5 w-3.5" />} title="Targets">
              {/* Rows on the paper, each one's own bar acting as its rule —
                  adding hairline dividers between them would read as a double
                  line under every target. */}
              <div className="mt-3.5 flex flex-col gap-3">
                {TARGETS.map((t) => {
                  const actual =
                    t.metric === "active_30d"
                      ? metrics.active_30d
                      : (metrics[t.metric].at(-1) ?? 0);
                  return (
                    <div key={t.metric}>
                      <p className="text-[13px] text-muted">
                        <span className="font-mono tabular-nums text-ink">
                          {actual} / {t.target}
                        </span>{" "}
                        {t.label} {t.period}
                      </p>
                      {/* Informs, never polices: a target bar has no red state. */}
                      <ProgressTrack
                        pct={Math.min(Math.round((actual / t.target) * 100), 100)}
                      />
                    </div>
                  );
                })}
              </div>
            </Section>
          </>
        )}
      </main>
    </>
  );
}

/**
 * Air, by role — the trip page's own three-step scale (see its `AIR`). Two
 * movements here, and they're what the unevenness says out loud: capacity
 * (Health, then the meters no API can reach) is one, growth (accounts, the
 * funnel, the targets) is the other. `tight` binds a caption to its own
 * explanatory line.
 */
const AIR = {
  tight: "mt-2",
  section: "mt-8",
  movement: "mt-12",
} as const;

/**
 * A section is a ruled caption and its content directly on the paper — the
 * shared {@link SectionHeader}, not a local lookalike, so a change to the
 * app's section grammar reaches this page too. Every section declares its own
 * top air, hence `[&>*:first-child]:mt-0` on the `<main>` wrapper.
 */
function Section({
  icon,
  title,
  air = AIR.section,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  air?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={air}>
      <SectionHeader title={title} icon={icon} />
      {children}
    </section>
  );
}

/**
 * A ruled column of peer rows on the paper: the flattened replacement for
 * what used to be one bordered panel per section. Matches the trip page's
 * list index exactly — `-mx-3` on the container and `px-3` on each row, so
 * every rule reaches the margin while the text stays flush with its caption.
 */
function RuledColumn({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${AIR.tight} -mx-3 border-b border-hairline`}>
      {children}
    </div>
  );
}

function RuledRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-b border-hairline px-3 py-3 last:border-0">
      {children}
    </div>
  );
}

/** A capacity meter's Watch/Act cutoffs, as percentages of capacity. */
type Band = { watch: number; act: number };

/** Default capacity band: Normal below 70%, Watch to 90%, Act past that. */
const DEFAULT_BAND: Band = { watch: 70, act: 90 };

function bandStatus(pct: number, band: Band): "Normal" | "Watch" | "Act" {
  if (pct >= band.act) return "Act";
  if (pct >= band.watch) return "Watch";
  return "Normal";
}

/**
 * Capacity meter: colored bar plus a Normal/Watch/Act word, since color
 * alone is inaccessible to anyone colorblind and not skimmable in a
 * screenshot. `band` defaults to 70/90; pass a tighter one for a metric
 * whose failure mode warrants earlier warning (see CONNECTIONS_BAND).
 */
function Meter({ frac, band = DEFAULT_BAND }: { frac: number; band?: Band }) {
  const pct = Math.min(Math.max(frac * 100, 0), 100);
  const status = bandStatus(pct, band);
  const barTone = status === "Act" ? "bg-danger" : status === "Watch" ? "bg-amber" : "bg-ok";
  const textTone = status === "Act" ? "text-danger" : status === "Watch" ? "text-amber" : "text-ok";
  return (
    <>
      <div className="mt-2 h-[5px] overflow-hidden rounded-full bg-hairline">
        <div
          className={`h-full rounded-full ${barTone}`}
          style={{ width: `${Math.max(pct, 1.5)}%` }}
        />
      </div>
      <p className={`mt-1 text-[11px] font-semibold uppercase tracking-wide ${textTone}`}>
        {status}
      </p>
    </>
  );
}

function StatCard({
  icon,
  label,
  value,
  detail,
  frac,
  band,
  warning,
  series,
  trendLabel,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  detail?: string;
  frac?: number;
  band?: Band;
  warning?: string;
  series?: number[] | null;
  trendLabel?: string;
}) {
  const hasTrend = Boolean(series && series.length >= 2);
  return (
    <div className="rounded-xl border border-hairline bg-surface px-4 py-3.5">
      <p className="flex items-center gap-1.5 stencil text-faint">
        {icon}
        {label}
      </p>
      <div className="mt-1 flex items-end justify-between gap-3">
        <p className="font-mono text-[19px] tabular-nums text-ink">{value}</p>
        {hasTrend && <Sparkline values={series ?? null} />}
      </div>
      {detail && <p className="mt-0.5 text-[12px] text-muted">{detail}</p>}
      {frac !== undefined && <Meter frac={frac} band={band} />}
      {warning && <p className="mt-1 text-[12px] font-medium text-danger">{warning}</p>}
      {hasTrend && trendLabel && (
        <p className="mt-1 text-[11px] text-faint">{trendLabel}</p>
      )}
    </div>
  );
}

/**
 * The daily cron that both keeps the project awake and how long since it
 * last actually ran, at 0/1-2/3+ days: 0 is normal, a single skipped day
 * self-heals tomorrow (Watch), 3+ means something is actually broken,
 * separate from Supabase's own week-long auto-pause grace period.
 */
const SNAPSHOT_BAND: Band = { watch: 1, act: 3 };

/**
 * The free tier's sharpest cliff for a quiet app: no API activity for about
 * a week and Supabase pauses the whole project.
 */
function QuietSpellCard({
  days,
  lastSnapshotDays,
}: {
  days: number | null;
  lastSnapshotDays: number | null;
}) {
  const snapshotStatus = lastSnapshotDays === null ? null : bandStatus(lastSnapshotDays, SNAPSHOT_BAND);
  return (
    <div className="rounded-xl border border-hairline bg-surface px-4 py-3.5">
      <p className="flex items-center gap-1.5 stencil text-faint">
        <MoonIcon className="h-3.5 w-3.5" />
        Quiet spell
      </p>
      <p className="mt-1 font-mono text-[19px] tabular-nums text-ink">
        {days === null ? "—" : days === 0 ? "active today" : `${days} day${days === 1 ? "" : "s"} quiet`}
      </p>
      <p className="mt-0.5 text-[12px] text-muted">
        Supabase pauses a free project after ~{AUTO_PAUSE_DAYS} silent days.
        The daily snapshot keeps it awake regardless.
      </p>
      {days !== null && <Meter frac={days / AUTO_PAUSE_DAYS} />}
      {lastSnapshotDays !== null && (
        <p
          className={`mt-2 text-[12px] ${
            snapshotStatus === "Act" ? "text-danger" : snapshotStatus === "Watch" ? "text-amber" : "text-muted"
          }`}
        >
          Last snapshot: {lastSnapshotDays === 0 ? "today" : `${lastSnapshotDays} day${lastSnapshotDays === 1 ? "" : "s"} ago`}
        </p>
      )}
    </div>
  );
}

const BLIND_SPOTS = [
  {
    label: "Supabase egress",
    body: "5 GB/month on the free plan; the meter only exists on their dashboard.",
    href: SUPABASE_USAGE_URL,
    linkText: "Supabase usage",
  },
  {
    label: "Vercel usage",
    body: "100 GB bandwidth and ~1M function calls a month on Hobby. No usage API on this plan.",
    href: VERCEL_USAGE_URL,
    linkText: "Vercel dashboard",
  },
  {
    label: "Auth email",
    body: "Confirmation mail goes out via Resend at up to 30 an hour. Sends aren't countable from here.",
    href: RESEND_URL,
    linkText: "Resend emails",
  },
] as const;

/**
 * One meter with no API behind it. Two columns from `sm` up — the name of the
 * thing, then why it matters and where to go and look — collapsing to a
 * stacked pair on a phone, which is the same shape a definition list has
 * always taken there.
 */
function BlindSpotRow({
  label,
  body,
  href,
  linkText,
}: {
  label: string;
  body: string;
  href: string;
  linkText: string;
}) {
  return (
    <RuledRow>
      <div className="sm:grid sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-4">
        <p className="stencil pt-0.5 text-faint">{label}</p>
        <div className="mt-1 sm:mt-0">
          <p className="text-[12.5px] leading-relaxed text-muted">{body}</p>
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-block text-[12.5px] text-pine underline underline-offset-2 transition-colors hover:text-pine-deep"
          >
            {linkText} ↗
          </a>
        </div>
      </div>
    </RuledRow>
  );
}

/**
 * A neutral progress track for the two informational bars (targets, funnel
 * stages) that carry no Normal/Watch/Act state — {@link Meter} owns the ones
 * that do. The track is `hairline-strong`, not `hairline`: at 1.13:1 against
 * the paper ground a plain hairline track is invisible once the white card
 * behind it is gone (the same fix `ListRow`'s meter needed).
 */
function ProgressTrack({ pct }: { pct: number }) {
  return (
    <div className="mt-1 h-[5px] overflow-hidden rounded-full bg-hairline-strong">
      <div
        className="h-full rounded-full bg-pine"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/**
 * Trend for a growth card: daily snapshot values once there are at least
 * two, otherwise the live weekly buckets, otherwise nothing (the card shows
 * its number without a line).
 */
/** "269 lists (plus 45 samples)" — same idiom as the Real trips growth card. */
function withSamples(real: number, demo: number, label: string): string {
  const base = `${real} ${label}`;
  return demo > 0 ? `${base} (plus ${demo} sample${demo === 1 ? "" : "s"})` : base;
}

function trendSeries(
  snapshots: OpsSnapshot[] | null,
  pick: (s: OpsSnapshot) => number,
  weekly: OpsMetrics["weekly_signups"] | null,
): number[] | null {
  if (snapshots && snapshots.length >= 2) return snapshots.map(pick);
  return weekly;
}

function GrowthCard({
  icon,
  label,
  total,
  detail,
  weekly,
  series,
}: {
  icon?: React.ReactNode;
  label: string;
  total: number;
  detail?: string;
  weekly?: number[];
  series: number[] | null;
}) {
  const thisWeek = weekly?.at(-1);
  const lastWeek = weekly?.at(-2);
  return (
    <div className="rounded-xl border border-hairline bg-surface px-4 py-3.5">
      <p className="flex items-center gap-1.5 stencil text-faint">
        {icon}
        {label}
      </p>
      <div className="mt-1 flex items-end justify-between gap-3">
        <p className="font-mono text-[24px] leading-none tabular-nums text-ink">{total}</p>
        <Sparkline values={series} />
      </div>
      <p className="mt-1.5 text-[12px] text-muted">
        {thisWeek !== undefined && (
          <>
            <span className={thisWeek > 0 ? "font-medium text-ok" : undefined}>
              +{thisWeek} this week
            </span>
            {lastWeek !== undefined && ` · +${lastWeek} last week`}
          </>
        )}
        {thisWeek !== undefined && detail && " · "}
        {detail}
      </p>
    </div>
  );
}

/**
 * Three stages only, by design — see ActivationFunnel's doc comment. Each
 * row after the first shows conversion from the immediately preceding
 * stage, not from "created," so a low number here reads as "where's the
 * drop-off" rather than one flat percentage repeated three times.
 */
function FunnelStages({ funnel }: { funnel: ActivationFunnel }) {
  const stages: Array<{ label: string; count: number }> = [
    { label: "Gathering created", count: funnel.created },
    { label: "Another person joins", count: funnel.joined },
    { label: "First gap closed", count: funnel.gap_closed },
  ];
  return (
    /* Three stacked stages on the paper — same reasoning as Targets: each
       stage's own bar is the rule between it and the next. */
    <div className="mt-3.5 flex flex-col gap-3.5">
      {stages.map((stage, i) => {
        const prev = i > 0 ? stages[i - 1].count : null;
        const pct = prev && prev > 0 ? Math.round((stage.count / prev) * 100) : null;
        return (
          <div key={stage.label}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[13px] text-muted">{stage.label}</p>
              <p className="font-mono text-[15px] tabular-nums text-ink">
                {stage.count}
                {pct !== null && (
                  <span className="ml-1.5 text-[12px] text-faint">{pct}%</span>
                )}
              </p>
            </div>
            <ProgressTrack
              pct={
                stages[0].count > 0
                  ? Math.max(
                      Math.round((stage.count / stages[0].count) * 100),
                      stage.count > 0 ? 1.5 : 0,
                    )
                  : 0
              }
            />
          </div>
        );
      })}
    </div>
  );
}

function Sparkline({ values }: { values: number[] | null }) {
  if (!values || values.length < 2) return null;
  const max = Math.max(...values, 1);
  const step = 120 / (values.length - 1);
  const points = values
    .map((v, i) => `${(i * step).toFixed(1)},${(25 - (v / max) * 22).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox="0 0 120 28" className="h-7 w-[120px] shrink-0 text-pine" aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
