"use client";

import { SubmitButton } from "@/components/SubmitButton";
import { useTripStore } from "@/components/TripStoreProvider";
import {
  dropDinnerRoleAction,
  takeDinnerRoleAction,
} from "@/app/trips/[tripId]/dinner-actions";
import { COURSE_LABELS, DINNER_COURSES, type DinnerRole } from "@/lib/dinner";

export function DinnerRoles({
  tripId,
  serverRoles,
  currentMemberId,
  returnTo,
}: {
  tripId: string;
  serverRoles: DinnerRole[];
  currentMemberId: string | null;
  returnTo: string;
}) {
  const store = useTripStore();
  const roles = store.dinner?.roles ?? serverRoles;
  if (!currentMemberId) return null;

  return (
    <section aria-labelledby="dinner-jobs">
      <div className="flex items-baseline gap-3 border-b border-hairline-strong pb-2">
        <h2 id="dinner-jobs" className="stencil text-ink">
          Jobs
        </h2>
        <p className="text-[13px] text-muted">Who&apos;s backstopping, carving or washing up.</p>
      </div>
      {roles.length > 0 ? (
        <ul className="mt-1">
          {roles.map((role) => (
            <li
              key={role.id}
              className="flex min-h-11 items-center gap-2 border-b border-hairline text-[14px]"
            >
              <span className="font-medium text-ink">{role.memberName}</span>
              <span aria-hidden="true" className="flex-1 border-b border-dotted border-hairline-strong" />
              <span className="text-muted">
                {role.roleKind === "backstop"
                  ? role.course
                    ? `backstopping ${COURSE_LABELS[role.course].toLowerCase()}`
                    : "backstopping the whole dinner"
                  : role.label}
              </span>
              {role.memberId === currentMemberId && (
                <form action={dropDinnerRoleAction}>
                  <input type="hidden" name="trip_id" value={tripId} />
                  <input type="hidden" name="role_id" value={role.id} />
                  <input type="hidden" name="return_to" value={returnTo} />
                  <SubmitButton className="min-h-11 px-1 text-[13px] text-muted underline underline-offset-2 hover:text-ink">
                    Drop
                  </SubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13.5px] text-muted">Nobody&apos;s taken a job yet.</p>
      )}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:gap-6">
        <form action={takeDinnerRoleAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <input type="hidden" name="role_kind" value="backstop" />
          <label className="text-[13px] text-ink">
            Cover it if it runs short
            <select
              name="course"
              defaultValue="whole"
              className="mt-1 block min-h-11 rounded-lg border border-field bg-surface px-2 text-[14px]"
            >
              <option value="whole">Whole dinner</option>
              {DINNER_COURSES.filter((course) => course !== "other").map((course) => (
                <option key={course} value={course}>
                  {COURSE_LABELS[course]}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton className="min-h-11 rounded-full border border-hairline-strong bg-surface px-4 text-[14px] transition-colors hover:border-pine hover:text-pine">
            Take it
          </SubmitButton>
        </form>
        <form action={takeDinnerRoleAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <input type="hidden" name="role_kind" value="custom" />
          <label className="text-[13px] text-ink">
            Another job
            <input
              name="label"
              required
              placeholder="Washing up"
              className="mt-1 block min-h-11 w-44 rounded-lg border border-field bg-surface px-3 text-[14px] placeholder:text-faint"
            />
          </label>
          <SubmitButton className="min-h-11 rounded-full border border-hairline-strong bg-surface px-4 text-[14px] transition-colors hover:border-pine hover:text-pine">
            Take it
          </SubmitButton>
        </form>
      </div>
    </section>
  );
}
