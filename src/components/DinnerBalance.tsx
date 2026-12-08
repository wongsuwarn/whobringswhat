"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useLiveListItems } from "@/components/LiveListStats";
import { SuggestionMark } from "@/components/SuggestionMark";
import { useTripStore } from "@/components/TripStoreProvider";
import { formatTimeOfDay } from "@/lib/dates";
import {
  civilTodayUtc,
  dinnerBalance,
  dishesFromItems,
  type DinnerBalance as Balance,
} from "@/lib/dinner";
import { dinnerIdea, dinnerIdeaHref, hostNudge } from "@/lib/dinner-ideas";
import type { ItemWithClaims } from "@/types/models";

/** Live balance for one dinner list, from the trip store's snapshot. */
export function useDinnerBalance(listId: string, serverItems: ItemWithClaims[]): Balance | null {
  const store = useTripStore();
  const items = useLiveListItems(listId, serverItems);
  const dinner = store.dinner;
  return useMemo(() => {
    if (!dinner) return null;
    return dinnerBalance({
      items: dishesFromItems(items),
      members: dinner.members.map((member) => ({
        id: member.id,
        attendance: member.attendance,
        extraAdults: member.extraAdults,
        extraKids: member.extraKids,
        isDependent: member.isDependent,
      })),
      needs: dinner.needs,
      roles: dinner.roles,
      ovenCount: dinner.ovenCount,
      startDate: dinner.startDate,
      startTimeLabel: formatTimeOfDay(dinner.startTime),
      today: civilTodayUtc(),
    });
  }, [dinner, items]);
}

/**
 * "The table": one bar per course against confirmed headcount, essentials as
 * counts, then the fixed warnings from dinnerBalance. A short course is drawn
 * in amber, a covered one in damson. On the sample dinner only, at most one
 * idea (static text, see dinner-ideas.ts) and, for the host, one nudge.
 */
export function DinnerBalance({
  tripId,
  listId,
  serverItems,
  ideaPath,
  canWrite,
  isHost,
  isDemo,
}: {
  tripId: string;
  listId: string;
  serverItems: ItemWithClaims[];
  /** Page path the idea's prefill link returns to. */
  ideaPath: string;
  canWrite: boolean;
  isHost: boolean;
  /** Ideas and the host nudge are fixed sample text: the sample dinner only. */
  isDemo: boolean;
}) {
  const balance = useDinnerBalance(listId, serverItems);
  if (!balance) return null;

  const headcount =
    balance.probable > 0
      ? `${balance.confirmed} coming · ${balance.probable} probably`
      : `${balance.confirmed} coming`;
  const idea = isDemo && canWrite ? dinnerIdea(balance) : null;
  const nudge = isDemo && isHost ? hostNudge(balance) : null;

  return (
    <section
      className="mt-4 border border-hairline-strong bg-surface px-4 pb-4 pt-3 sm:px-5"
      aria-label="How the table is balancing"
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-hairline pb-2">
        <h2 className="stencil text-ink">The table</h2>
        <p className="stencil text-faint">{headcount}</p>
      </div>
      {balance.bars.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3.5">
          {balance.bars.map((bar) => {
            const width =
              bar.target <= 0 ? 0 : Math.min(100, Math.round((bar.covered / bar.target) * 100));
            const short = bar.covered < bar.target;
            return (
              <li key={bar.course}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-display text-[18px] leading-tight text-ink">{bar.label}</span>
                  <span className="text-[13px] tabular-nums text-muted">
                    {bar.covered} of {bar.target}
                    <span className="sr-only"> portions</span>
                  </span>
                </div>
                <div className="mt-1.5 h-2 bg-hairline" aria-hidden="true">
                  <div
                    className={`h-full ${short ? "bg-amber" : "bg-pine"}`}
                    style={{ width: `${width}%` }}
                  />
                </div>
                {bar.gapLine && <p className="mt-1 text-[13px] text-amber-deep">{bar.gapLine}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {balance.essentials.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1 border-t border-hairline pt-3">
          {balance.essentials.map((row) => (
            <li key={row.id} className="flex items-baseline gap-2 text-[14px]">
              <span className="text-ink">{row.name}</span>
              <span aria-hidden="true" className="flex-1 border-b border-dotted border-hairline-strong" />
              <span
                className={`tabular-nums ${row.covered < row.needed ? "text-amber-deep" : "text-muted"}`}
              >
                {row.covered} of {row.needed}
              </span>
            </li>
          ))}
        </ul>
      )}
      {balance.warnings.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1.5 border-t border-hairline pt-3" role="status">
          {balance.warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-2 text-[14px] text-amber-deep">
              <span
                aria-hidden="true"
                className="mt-[5px] h-2.5 w-2.5 flex-none rounded-full border-2 border-amber-deep"
              />
              {warning}
            </li>
          ))}
        </ul>
      )}
      {idea && (
        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-hairline pt-3 text-[14px] text-ink">
          <SuggestionMark />
          <span className="stencil text-faint">Idea</span>
          <span>
            {idea.name}
            <span className="text-muted"> — {idea.note}</span>
          </span>
          {/* A full load, so the add form's uncontrolled fields pick up the
              prefill; a router push would keep the old defaultValues. */}
          <a
            href={dinnerIdeaHref(idea, ideaPath)}
            className="inline-flex min-h-6 items-center font-medium text-pine underline decoration-pine/40 underline-offset-2 hover:decoration-pine"
          >
            Bring this
          </a>
        </p>
      )}
      {nudge && (
        <p className="mt-3 text-[13.5px] text-muted">
          {nudge}{" "}
          <Link
            href={`/trips/${tripId}/asks`}
            className="inline-flex min-h-6 items-center font-medium text-pine underline decoration-pine/40 underline-offset-2 hover:decoration-pine"
          >
            Ask the group
          </Link>
        </p>
      )}
    </section>
  );
}
