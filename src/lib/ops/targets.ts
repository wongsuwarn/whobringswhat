/**
 * Growth targets for /ops. Deliberately constants in code: a target is a
 * founder's own commitment, edited a few times a year — a settings UI for
 * an audience of one would be machinery for its own sake. Change the
 * numbers here, commit, done.
 *
 * `weekly_*` metrics compare the target against the current week's count
 * (the last element of the matching ops_metrics() array); `active_30d`
 * compares against the rolling 30-day figure as it stands.
 */

export type TargetMetric =
  | "weekly_signups"
  | "weekly_trips"
  | "weekly_joins"
  | "active_30d";

export const TARGETS: {
  label: string;
  metric: TargetMetric;
  target: number;
  period: "this week" | "right now";
}[] = [
  { label: "new accounts", metric: "weekly_signups", target: 5, period: "this week" },
  { label: "real trips started", metric: "weekly_trips", target: 3, period: "this week" },
  { label: "joins via invite link", metric: "weekly_joins", target: 5, period: "this week" },
  { label: "people signed in within 30 days", metric: "active_30d", target: 10, period: "right now" },
];
