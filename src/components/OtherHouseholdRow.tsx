"use client";

import Link from "next/link";
import { useLiveListStats } from "@/components/LiveListStats";
import { TalkChip } from "@/components/MessageThread";
import { personColor, initials } from "@/lib/avatar";
import { progressLabel } from "@/lib/progress";
import type { Thread } from "@/lib/messages";
import type { ListWithItems, TripSubgroup } from "@/types/models";

/**
 * A sealed household card on the trip page's index — "use client" for the
 * same reason `ListRow` is: it needs the trip store's live items via
 * `useLiveListStats`, and a Server Component can't hand a Client Component
 * a function child.
 */
export function OtherHouseholdRow({
  list,
  subgroup,
  tripId,
  settingUp = false,
  talk = null,
}: {
  list: ListWithItems;
  subgroup: TripSubgroup;
  tripId: string;
  /** You can write to it — they haven't joined yet and you own the trip. */
  settingUp?: boolean;
  /** Sealed doesn't mean silent: you can still ask about their kit. */
  talk?: Thread | null;
}) {
  const stats = useLiveListStats(list.id, list.items);
  const label = progressLabel(stats, {
    isGroupView: true,
    soloVerb: "packed",
  });
  return (
    <Link
      href={`/trips/${tripId}/lists/${list.id}`}
      className={`flex items-center gap-3 border-b px-3 py-3 transition-colors last:border-0 ${
        settingUp
          ? "border-hairline hover:bg-pine-soft/30"
          : "border-dashed border-hairline-strong hover:bg-surface/60"
      }`}
    >
      <span
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-white"
        style={{ backgroundColor: personColor(subgroup.id) }}
        aria-hidden="true"
      >
        {initials(subgroup.name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-medium text-ink">
          {subgroup.name} · {list.name}
        </p>
        <p className="text-[12.5px] text-muted">
          {stats.total > 0 ? label : "Empty so far"}
        </p>
      </div>
      {talk && <TalkChip thread={talk} />}
      {/* "view" is an outline rather than a fill since the row moved onto
          the paper — a 60%-opacity hairline fill was legible against white
          and is all but invisible against the ground. "set up" keeps its
          pine fill: it's the one that's actually offering you something. */}
      <span
        className={`stencil shrink-0 rounded-full px-2.5 py-1 ${
          settingUp
            ? "bg-pine-soft text-pine-deep"
            : "border border-hairline-strong text-muted"
        }`}
      >
        {settingUp ? "set up" : "view"}
      </span>
    </Link>
  );
}
