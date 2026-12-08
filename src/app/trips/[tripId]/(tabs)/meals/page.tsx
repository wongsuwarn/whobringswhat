import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import { getTripDietaryTags } from "@/lib/data/trips";
import { markThreadRead } from "@/lib/data/messages";
import { threadFor } from "@/lib/messages";
import { canWriteList } from "@/lib/lists";
import { isSingleDay } from "@/lib/dates";
import { mapsDirectionsUrl } from "@/lib/maps";
import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/SubmitButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MessageThread, TalkChip } from "@/components/MessageThread";
import { TrashIcon } from "@/components/icons";
import { SectionHeader } from "@/components/SectionHeader";
import { DishContributionFields } from "@/components/DishContributionFields";
import type { Meal, MealSlot } from "@/types/models";
import {
  addMealAction,
  addMealIngredientsAction,
  deleteMealAction,
  updateMealAction,
} from "../../actions";

/**
 * A rota, not a recipe app: a meal is a slot, an optional cook, and freeform
 * notes. Structure stops exactly there — but ingredients can hop straight
 * onto a shopping list (items carry meal_id) instead of being retyped.
 */

// Section air (Kit List composition, same tiers as `(tabs)/page.tsx`'s own
// `AIR`): peer day/slot sections stay even; the add-meal panel below them is
// its own movement.
const AIR = {
  section: "mt-8",
  movement: "mt-10",
} as const;

const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];
const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
};

function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

export default async function MealsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ meal?: string; confirm?: string }>;
}) {
  const { tripId } = await params;
  const { meal: openMealId, confirm } = await searchParams;
  const {
    supabase,
    trip,
    lists,
    members,
    subgroups,
    meals,
    threads,
    currentMember,
    isGroupTrip,
  } = await getTripBundle(tripId);
  if (!trip) notFound();
  if (trip.is_dinner === true) redirect(`/trips/${tripId}`);

  const dietaryTags = await getTripDietaryTags(supabase, tripId);

  const householdName = (subgroupId: string | null) =>
    subgroupId ? (subgroups.find((s) => s.id === subgroupId)?.name ?? null) : null;

  // Naming a meal in the URL opens it and marks its thread read — the native
  // disclosure arrow deliberately doesn't, since every meal's thread is in
  // the DOM whether or not it's expanded.
  if (openMealId && isGroupTrip) {
    try {
      await markThreadRead(supabase, tripId, openMealId);
    } catch {
      // A badge that stays lit beats a broken rota.
    }
  }

  // One day means one day: no per-day headers, no day picker. Keyed on the
  // date shape, not on trip-vs-event (a day hike's meals don't group by day
  // either). A picnic's food is just "what we're bringing".
  const singleDay = isSingleDay(trip);
  const isEvent = trip.kind === "event";
  // A single-day event's meals are contributions, not a schedule: group by
  // slot ("who's bringing what to dinner") instead of by day, and stop
  // asking for a slot once there's only ever been one in play.
  const dishView = isEvent && singleDay;

  const memberById = new Map(members.map((m) => [m.id, m]));
  // The header counts packers only ("8 people"), because that's about who's
  // coordinating gear. Food is different — a dependent doesn't pack a bag but
  // still eats — so this deliberately counts everyone. Left unexplained, the
  // two numbers next to each other on the same trip read as a typo rather
  // than two different facts.
  const dependents = members.filter((m) => m.is_dependent);

  // The dietary summary is the tags' one moment of glory: surfaced where
  // they change a decision (what to cook), invisible elsewhere.
  const tagCounts = new Map<string, number>();
  for (const t of dietaryTags) {
    const key = t.tag.trim().toLowerCase();
    tagCounts.set(key, (tagCounts.get(key) ?? 0) + 1);
  }
  const dietSummary = [...tagCounts.entries()]
    .map(([tag, n]) => `${n} ${tag}`)
    .join(" · ");

  // Group by day — or, for a single-day event, by slot, so dishes for the
  // same occasion sit together under "Dinner" instead of scattering by date.
  const byDay = new Map<string, Meal[]>();
  for (const meal of meals) {
    const key = dishView ? (meal.slot ?? "") : (meal.day ?? "");
    byDay.set(key, [...(byDay.get(key) ?? []), meal]);
  }
  const dayKeys = dishView
    ? [...byDay.keys()].sort((a, b) => {
        if (a === "") return 1;
        if (b === "") return -1;
        return SLOT_ORDER.indexOf(a as MealSlot) - SLOT_ORDER.indexOf(b as MealSlot);
      })
    : [...byDay.keys()].sort((a, b) => {
        if (a === "") return 1;
        if (b === "") return -1;
        return a.localeCompare(b);
      });
  if (!dishView) {
    for (const key of dayKeys) {
      byDay
        .get(key)!
        .sort(
          (a, b) =>
            (a.slot ? SLOT_ORDER.indexOf(a.slot) : 99) -
            (b.slot ? SLOT_ORDER.indexOf(b.slot) : 99),
        );
    }
  }

  // Where ingredients can land: lists this member can write, shopping first.
  const writableLists = lists
    .filter((l) => canWriteList(l, currentMember, members))
    .sort((a, b) =>
      a.kind === "shopping" ? -1 : b.kind === "shopping" ? 1 : 0,
    );
  const defaultListId =
    writableLists.find((l) => l.kind === "shopping")?.id ?? "new";

  const returnTo = `/trips/${tripId}/meals`;
  const confirmingMeal = meals.find((m) => m.id === confirm) ?? null;
  const confirmingMealThread = confirmingMeal
    ? threadFor(threads, confirmingMeal.id)
    : null;
  const confirmingMealMessageCount = confirmingMealThread?.messages.length ?? 0;
  const deleteMealConsequences = confirmingMealMessageCount > 0
    ? `The conversation on this one — ${confirmingMealMessageCount} message${confirmingMealMessageCount === 1 ? "" : "s"} — goes with it.`
    : "Nothing else is attached to it.";

  return (
    <div className="[&>*:first-child]:mt-0">
      {isGroupTrip && (
        <p className="text-[13px] text-muted">
          Cooking for {members.length}
          {dependents.length > 0 && " — little ones included"}
          {dietSummary && (
            <span className="text-amber-deep"> · {dietSummary}</span>
          )}
        </p>
      )}

      {meals.length === 0 && (
        <p className="mt-3 text-[14px] text-muted">
          {dishView ? "No dishes" : "No food"} planned yet —{" "}
          {isEvent ? "an event" : "a trip"} without a food plan is also a
          plan.
        </p>
      )}

      {dayKeys.map((dayKey) => (
        <section key={dayKey || "anytime"} className={AIR.section}>
          {(dishView || !singleDay) && (
            <SectionHeader
              title={
                dishView
                  ? dayKey
                    ? SLOT_LABEL[dayKey as MealSlot]
                    : "No slot"
                  : dayKey
                    ? dayLabel(dayKey)
                    : "Anytime"
              }
            />
          )}
          <div className="-mx-3 mt-2 border-b border-hairline">
            {byDay.get(dayKey)!.map((meal) => {
              const cook = meal.assigned_to
                ? memberById.get(meal.assigned_to)
                : null;
              return (
                <details
                  key={meal.id}
                  id={`meal-${meal.id}`}
                  open={openMealId === meal.id || undefined}
                  className="group border-b border-hairline last:border-0"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 transition-colors hover:bg-pine-soft/30 [&::-webkit-details-marker]:hidden">
                    {isGroupTrip &&
                      (cook ? (
                        <Avatar
                          memberId={cook.id}
                          name={cook.display_name}
                          color={cook.avatar_color}
                          size="md"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border-[1.6px] border-dashed border-hairline-strong text-muted"
                        >
                          +
                        </span>
                      ))}
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-ink">
                        {meal.slot && !dishView
                          ? `${SLOT_LABEL[meal.slot]} — `
                          : ""}
                        {meal.name}
                      </p>
                      <p className="text-[12.5px] text-muted">
                        {cook
                          ? cook.id === currentMember?.id
                            ? "You're cooking"
                            : `${cook.display_name}'s cooking`
                          : null}
                        {cook && meal.notes ? " · " : null}
                        {meal.notes}
                        {meal.venue_postcode && (
                          <>
                            {(cook || meal.notes) && " · "}
                            <a
                              href={mapsDirectionsUrl(meal.venue_postcode)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-pine underline-offset-2 hover:underline"
                            >
                              Directions
                            </a>
                          </>
                        )}
                      </p>
                    </div>
                    {isGroupTrip && !cook && (
                      <span className="shrink-0 rounded-full bg-amber-soft px-2.5 py-1 text-[12px] font-semibold text-amber-deep">
                        Who&apos;s cooking?
                      </span>
                    )}
                    {/* A link rather than part of the toggle: tapping it both
                        opens the meal and marks its thread read, which the
                        native disclosure arrow can't do. prefetch={false},
                        same as everywhere else a thread opens. */}
                    {isGroupTrip && openMealId !== meal.id && threadFor(threads, meal.id).messages.length > 0 && (
                      <Link
                        href={`/trips/${tripId}/meals?meal=${meal.id}#meal-${meal.id}`}
                        prefetch={false}
                        className="shrink-0"
                      >
                        <TalkChip thread={threadFor(threads, meal.id)} />
                      </Link>
                    )}
                  </summary>

                  <div className="border-t border-hairline bg-canvas/50 px-3 py-4">
                    <form
                      action={updateMealAction}
                      className="flex flex-col gap-2.5"
                    >
                      <input type="hidden" name="trip_id" value={tripId} />
                      <input type="hidden" name="meal_id" value={meal.id} />
                      <input
                        type="hidden"
                        name="return_to"
                        value={`/trips/${tripId}/meals`}
                      />
                      {dishView ? (
                        <>
                          <DishContributionFields
                            idPrefix={`dish-${meal.id}`}
                            initialMode={meal.venue_postcode ? "eating_out" : "dish"}
                            dishName={meal.venue_postcode ? "" : meal.name}
                            venueName={meal.venue_postcode ? meal.name : ""}
                            venuePostcode={meal.venue_postcode ?? ""}
                          />
                          <div className="flex flex-wrap gap-2">
                            <select
                              name="slot"
                              defaultValue={meal.slot ?? ""}
                              aria-label="Meal slot"
                              className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
                            >
                              <option value="">No slot</option>
                              {SLOT_ORDER.map((s) => (
                                <option key={s} value={s}>
                                  {SLOT_LABEL[s]}
                                </option>
                              ))}
                            </select>
                            {isGroupTrip && (
                              <select
                                name="assigned_to"
                                defaultValue={meal.assigned_to ?? ""}
                                aria-label="Who's cooking"
                                className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
                              >
                                <option value="">Nobody&apos;s cooking yet</option>
                                {members.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.id === currentMember?.id
                                      ? `${m.display_name} (you)`
                                      : m.display_name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <input
                            name="notes"
                            defaultValue={meal.notes ?? ""}
                            placeholder="Notes — veggie batch, no nuts…"
                            className="w-full rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] focus:border-pine focus:outline-none"
                          />
                        </>
                      ) : (
                        <>
                          <div className="flex flex-wrap gap-2">
                            <input
                              name="name"
                              defaultValue={meal.name}
                              required
                              aria-label="Meal name"
                              className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] focus:border-pine focus:outline-none"
                            />
                            {!singleDay && (
                              <input
                                type="date"
                                name="day"
                                defaultValue={meal.day ?? ""}
                                aria-label="Day"
                                className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
                              />
                            )}
                            <select
                              name="slot"
                              defaultValue={meal.slot ?? ""}
                              aria-label="Meal slot"
                              className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
                            >
                              <option value="">No slot</option>
                              {SLOT_ORDER.map((s) => (
                                <option key={s} value={s}>
                                  {SLOT_LABEL[s]}
                                </option>
                              ))}
                            </select>
                            {isGroupTrip && (
                              <select
                                name="assigned_to"
                                defaultValue={meal.assigned_to ?? ""}
                                aria-label="Who's cooking"
                                className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
                              >
                                <option value="">Nobody&apos;s cooking yet</option>
                                {members.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.id === currentMember?.id
                                      ? `${m.display_name} (you)`
                                      : m.display_name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <input
                              name="notes"
                              defaultValue={meal.notes ?? ""}
                              placeholder="Notes — veggie batch, no nuts…"
                              className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] focus:border-pine focus:outline-none"
                            />
                            <input
                              name="venue_postcode"
                              defaultValue={meal.venue_postcode ?? ""}
                              autoComplete="postal-code"
                              autoCapitalize="characters"
                              aria-label="Eating out — postcode for directions"
                              placeholder="Eating out? Postcode"
                              className="w-44 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
                            />
                          </div>
                        </>
                      )}
                      <div className="flex items-center justify-between">
                        <SubmitButton
                          className="rounded-lg bg-pine px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-pine-deep"
                        >
                          Save
                        </SubmitButton>
                      </div>
                    </form>

                    <form
                      action={addMealIngredientsAction}
                      className="mt-3 flex flex-col gap-2 border-t border-hairline pt-3"
                    >
                      <input type="hidden" name="trip_id" value={tripId} />
                      <input type="hidden" name="meal_id" value={meal.id} />
                      <input
                        type="hidden"
                        name="return_to"
                        value={`/trips/${tripId}/meals`}
                      />
                      <label className="stencil text-faint">
                        Needs — straight onto the shopping list
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          name="ingredients"
                          placeholder="mince, beans, wraps"
                          className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
                        />
                        <select
                          name="list_id"
                          defaultValue={defaultListId}
                          aria-label="Which list"
                          className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
                        >
                          {writableLists.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                          {!writableLists.some((l) => l.kind === "shopping") && (
                            <option value="new">New “Food shopping” list</option>
                          )}
                        </select>
                        <SubmitButton
                          className="rounded-lg border border-hairline-strong px-4 py-2 text-[13.5px] font-medium text-muted transition-colors hover:border-pine hover:text-pine"
                        >
                          Add
                        </SubmitButton>
                      </div>
                    </form>

                    <Link
                      href={`${returnTo}?meal=${meal.id}&confirm=${meal.id}#meal-${meal.id}`}
                      aria-label={dishView ? "Delete dish" : "Delete meal"}
                      title={dishView ? "Delete dish" : "Delete meal"}
                      className="mt-3 inline-flex text-faint transition-colors hover:text-danger"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </Link>

                    {/* "Is anyone veggie?" / "I'll do Saturday" — the meal
                        rota's own conversation, kept on the meal. */}
                    {isGroupTrip && (
                      <div className="mt-4 border-t border-hairline pt-4">
                        <MessageThread
                          thread={threadFor(threads, meal.id)}
                          tripId={tripId}
                          currentMemberId={currentMember?.id ?? null}
                          returnTo={`/trips/${tripId}/meals?meal=${meal.id}#meal-${meal.id}`}
                          anchor={{ mealId: meal.id }}
                          householdName={householdName}
                          placeholder="Say something about this one…"
                          emptyLine="Who's cooking, what people can't eat, what to buy — ask here."
                        />
                      </div>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      ))}

      <section className={AIR.movement}>
        <SectionHeader title={dishView ? "Add a dish" : "Add meal"} />
        <form
          action={addMealAction}
          className="mt-3 flex flex-col gap-2.5"
        >
        <input type="hidden" name="trip_id" value={tripId} />
        <input
          type="hidden"
          name="return_to"
          value={`/trips/${tripId}/meals`}
        />
        {dishView ? (
          <>
            <DishContributionFields idPrefix="new-dish" />
            <div className="flex flex-wrap gap-2">
              <select
                name="slot"
                defaultValue=""
                aria-label="Meal slot"
                className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
              >
                <option value="">No slot</option>
                {SLOT_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {SLOT_LABEL[s]}
                  </option>
                ))}
              </select>
              {isGroupTrip && (
                <select
                  name="assigned_to"
                  defaultValue=""
                  aria-label="Who's cooking"
                  className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none sm:w-64"
                >
                  <option value="">Nobody&apos;s cooking yet</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id === currentMember?.id
                        ? `${m.display_name} (you)`
                        : m.display_name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <input
              name="notes"
              placeholder="Notes (optional)"
              className="w-full rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
            />
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <input
                name="name"
                required
                aria-label="Meal name"
                placeholder="Campfire chilli"
                className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
              />
              {!singleDay && (
                <input
                  type="date"
                  name="day"
                  min={trip.start_date ?? undefined}
                  max={trip.end_date ?? undefined}
                  aria-label="Day"
                  className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
                />
              )}
              <select
                name="slot"
                defaultValue=""
                aria-label="Meal slot"
                className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
              >
                <option value="">No slot</option>
                {SLOT_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {SLOT_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            {isGroupTrip && (
              <select
                name="assigned_to"
                defaultValue=""
                aria-label="Who's cooking"
                className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none sm:w-64"
              >
                <option value="">Nobody&apos;s cooking yet</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === currentMember?.id
                      ? `${m.display_name} (you)`
                      : m.display_name}
                  </option>
                ))}
              </select>
            )}
            <div className="flex flex-wrap gap-2">
              <input
                name="notes"
                placeholder="Notes (optional)"
                className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
              />
              <input
                name="venue_postcode"
                autoComplete="postal-code"
                autoCapitalize="characters"
                aria-label="Eating out — postcode for directions"
                placeholder="Eating out? Postcode"
                className="w-44 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
              />
            </div>
          </>
        )}
        <SubmitButton
          className="self-start rounded-lg bg-pine px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-pine-deep"
        >
          {dishView ? "Add dish" : "Add meal"}
        </SubmitButton>
        </form>
      </section>

      {confirmingMeal && (
        <ConfirmDialog
          title={`Delete “${confirmingMeal.name}”?`}
          consequences={deleteMealConsequences}
          confirmLabel={dishView ? "Delete dish" : "Delete meal"}
          cancelHref={`${returnTo}?meal=${confirmingMeal.id}#meal-${confirmingMeal.id}`}
          action={deleteMealAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="meal_id" value={confirmingMeal.id} />
          <input type="hidden" name="return_to" value={returnTo} />
        </ConfirmDialog>
      )}
    </div>
  );
}
