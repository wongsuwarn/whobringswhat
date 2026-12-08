"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { tryAction } from "@/lib/action-errors";
import { createClient } from "@/lib/supabase/server";
import {
  acceptGearSuggestion,
  addDietaryTag,
  addMeal,
  addMealIngredients,
  addNextTimeNote,
  addTripMember,
  applyTemplateToTrip,
  assignMemberSubgroup,
  cloneTrip,
  createList,
  createSubgroup,
  deleteDietaryTag,
  deleteSubgroup,
  deleteMeal,
  deleteNextTimeNote,
  deleteTrip,
  getTrip,
  getTripMembers,
  publishListAsTemplate,
  publishTemplateToWeb,
  removeTripMember,
  rotateInviteCode,
  rotateShareToken,
  saveListAsTemplate,
  setDebriefNote,
  setMemberColor,
  setMemberDependent,
  setMemberAnonymizeName,
  setMemberDisplayName,
  setClaimReturned,
  setItemBorrowedReturned,
  setNextTimeNoteDone,
  updateMeal,
  updateTrip,
} from "@/lib/data/trips";
import { deleteMessage, postMessage } from "@/lib/data/messages";
import { normaliseTripDates } from "@/lib/dates";
import { suggestTripName } from "@/lib/trip-name";
import { sendMemberInviteEmail } from "@/lib/email";
import { memberInviteUrl } from "@/lib/site";
import type { List, Meal } from "@/types/models";

/**
 * Actions that appear on more than one page take an explicit `return_to`
 * (same convention as the list-page actions) so the user lands back where
 * they acted. Falls back to the trip page.
 */
function returnTo(formData: FormData, tripId: string): string {
  return String(formData.get("return_to") ?? "").trim() || `/trips/${tripId}`;
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

export async function addMemberAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();

  const displayName = String(formData.get("display_name") ?? "").trim();
  if (!displayName) {
    redirect(`/trips/${tripId}?error=Name is required`);
  }

  // A household can be chosen on the add form, so a new person lands in a home
  // instead of the "No household yet" bucket (which then needs a second trip
  // through the Move dropdown to fix).
  const subgroupId = String(formData.get("subgroup_id") ?? "").trim() || null;
  const isDependent = String(formData.get("is_dependent")) === "true";
  // automatic-send captain decision (wpt-invite-by-email-scope): typing an
  // email and submitting "Add person" sends the invite in this same action,
  // no separate confirm step.
  const email = String(formData.get("email") ?? "").trim() || null;
  let landing = returnTo(formData, tripId);

  await tryAction(landing, async () => {
    const member = await addTripMember(supabase, tripId, displayName, isDependent, email);
    if (subgroupId) await assignMemberSubgroup(supabase, member.id, subgroupId);

    if (email && !isDependent) {
      if (member.invite_token && member.invited_email) {
        // A failed send must never block the member from being created —
        // this is caught here, separately from tryAction's own catch, so a
        // Resend error can't turn into a misleading "that didn't save"
        // redirect for a member that in fact did save.
        try {
          const trip = await getTrip(supabase, tripId);
          await sendMemberInviteEmail({
            email: member.invited_email,
            memberName: member.display_name,
            tripName: trip?.name ?? "your trip",
            inviteUrl: memberInviteUrl(member.invite_token),
          });
        } catch (err) {
          console.error("member invite email failed to send", err);
        }
      } else {
        // No token minted for a non-dependent that was given an email only
        // ever means the account's invite send rate limit was hit (0097) —
        // the member is still added, just without an invite.
        landing = `${landing}${landing.includes("?") ? "&" : "?"}invite_status=throttled`;
      }
    }
  });

  // The header's "N people · N households" lives in the (tabs) layout, which
  // the redirect-to-same-page would serve from cache — bust the trip subtree so
  // the count updates straight away (same reasoning as renameTripAction).
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function createListAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();

  const name = String(formData.get("name") ?? "").trim();
  const kind = String(formData.get("kind") ?? "custom") as List["kind"];

  // One field for all three scopes: "everyone" | "personal" | a subgroup id.
  // Three radios can't share `subgroup_id` as a name, since "just me" isn't a
  // subgroup and "everyone" is the absence of one.
  const scope = String(formData.get("scope") ?? "everyone").trim();
  const personal = scope === "personal";
  const subgroupId = personal || scope === "everyone" ? null : scope;

  // Starting from a template forks its items in; otherwise a blank list.
  const templateId = String(formData.get("template_id") ?? "").trim();

  // A template already has a name worth having, so naming is only compulsory
  // for a blank list. Passing null lets apply_template_to_trip's coalesce
  // fall back to the template's own name — picking "Camping essentials"
  // shouldn't then make you think of a name for it.
  if (!name && !templateId) {
    const params = new URLSearchParams({
      error: "List name is required",
      kind,
      scope,
    });
    redirect(`/trips/${tripId}/lists/new?${params.toString()}`);
  }

  const back = `/trips/${tripId}`;
  let newListId = "";
  await tryAction(back, async () => {
    const list = templateId
      ? await applyTemplateToTrip(
          supabase,
          tripId,
          templateId,
          name || null,
          subgroupId,
          personal,
        )
      : await createList(supabase, tripId, name, kind, subgroupId, personal);
    newListId = list.id;
  });

  redirect(`/trips/${tripId}/lists/${newListId}`);
}

// A single-day event's "dish" form branches into two mutually exclusive
// choices — bringing something or eating out instead — via a
// `contribution_mode` radio (see DishContributionFields). Its presence
// decides which name field is authoritative and clears the postcode when
// the chosen mode isn't "eating out", even if a stale value sits in the
// other panel's now-hidden field. Absent entirely (every non-dishView
// form), behavior is unchanged: a plain "name" field and a postcode field
// that's used whenever set.
function resolveMealNameAndVenue(formData: FormData): {
  name: string;
  venuePostcode: string | null;
} {
  const contributionMode = String(formData.get("contribution_mode") ?? "").trim();
  if (contributionMode === "eating_out") {
    return {
      name: String(formData.get("venue_name") ?? "").trim(),
      venuePostcode: String(formData.get("venue_postcode") ?? "").trim() || null,
    };
  }
  if (contributionMode === "dish") {
    return { name: String(formData.get("name") ?? "").trim(), venuePostcode: null };
  }
  return {
    name: String(formData.get("name") ?? "").trim(),
    venuePostcode: String(formData.get("venue_postcode") ?? "").trim() || null,
  };
}

export async function addMealAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();

  const { name, venuePostcode } = resolveMealNameAndVenue(formData);
  if (!name) {
    redirect(`/trips/${tripId}?error=Meal name is required`);
  }

  const assignedTo = String(formData.get("assigned_to") ?? "").trim() || null;
  const slot = (String(formData.get("slot") ?? "").trim() || null) as Meal["slot"];
  const day = String(formData.get("day") ?? "").trim() || null;

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () =>
    addMeal(supabase, {
      trip_id: tripId,
      day,
      slot,
      name,
      assigned_to: assignedTo,
      notes: String(formData.get("notes") ?? "").trim() || null,
      venue_postcode: venuePostcode,
    }),
  );

  redirect(landing);
}

export async function deleteMealAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const mealId = String(formData.get("meal_id"));
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => deleteMeal(supabase, mealId));

  redirect(landing);
}

export async function addDietaryTagAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("trip_member_id"));
  const supabase = await requireUser();

  const tag = String(formData.get("tag") ?? "").trim();
  if (!tag) {
    redirect(`/trips/${tripId}?error=Tag is required`);
  }

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => addDietaryTag(supabase, memberId, tag));

  redirect(landing);
}

export async function deleteDietaryTagAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const tagId = String(formData.get("tag_id"));
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => deleteDietaryTag(supabase, tagId));

  redirect(landing);
}

export async function createSubgroupAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();

  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    redirect(`/trips/${tripId}?error=Subgroup name is required`);
  }

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => createSubgroup(supabase, tripId, name));

  // Refresh the layout header's household count (see addMemberAction).
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function deleteSubgroupAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const subgroupId = String(formData.get("subgroup_id"));
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => deleteSubgroup(supabase, subgroupId));

  // Refresh the layout header's household count (see addMemberAction).
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function assignMemberSubgroupAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  const subgroupId = String(formData.get("subgroup_id") ?? "").trim() || null;
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () =>
    assignMemberSubgroup(supabase, memberId, subgroupId),
  );

  redirect(landing);
}

/**
 * "Doesn't pack their own bag" — a small child. Keeps the trip solo (no
 * claim/coverage vocabulary) while letting items belong to them.
 */
export async function setMemberColorAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  // Empty string = back to the default hash colour.
  const color = String(formData.get("color") ?? "").trim() || null;
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  await tryAction(landing, () => setMemberColor(supabase, memberId, color));

  // The colour shows in the header's avatar cluster too.
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function setMemberDependentAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  const isDependent = String(formData.get("is_dependent")) === "true";
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  try {
    await setMemberDependent(supabase, memberId, isDependent);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Couldn't update that person";
    redirect(
      `${landing}${landing.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`,
    );
  }

  // Marking a dependent changes the packer count in the header (see
  // addMemberAction) — a dependent isn't counted among "N people".
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function setMemberAnonymizeNameAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  const anonymize = String(formData.get("anonymize_name")) === "true";
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  try {
    await setMemberAnonymizeName(supabase, memberId, anonymize);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Couldn't update that person";
    redirect(
      `${landing}${landing.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`,
    );
  }

  redirect(landing);
}

export async function setMemberDisplayNameAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  const name = String(formData.get("name") ?? "").trim();
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  // On failure the form must stay open with what was typed still in the
  // box, not just an error banner at the top of the page (same rule as
  // every other redirect-on-error path in this file — a bare `?error=`
  // redirect throws the POST body away). `rename` reopens the inline form
  // for this member; `rename_name` re-seeds its value.
  const reopenOnError = (message: string) => {
    const params = new URLSearchParams({
      error: message,
      rename: memberId,
      rename_name: name,
    });
    redirect(
      `${landing}${landing.includes("?") ? "&" : "?"}${params.toString()}`,
    );
  };

  if (!name) {
    reopenOnError("Give them a name.");
  }

  try {
    await setMemberDisplayName(supabase, memberId, name);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Couldn't rename that person";
    reopenOnError(message);
  }

  // Read everywhere display_name is (item claims, claimant chips, meal
  // assignment) — same reasoning as renameTripAction's revalidate.
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function removeMemberAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  let errorMessage: string | null = null;
  try {
    await removeTripMember(supabase, memberId);
  } catch (err) {
    // The owner-removal guard is the one failure a user can actually hit
    // here (everything else — bad id, not a member — shouldn't happen from
    // this UI) — surface it rather than silently no-op-ing.
    errorMessage = err instanceof Error ? err.message : "Couldn't remove that person";
  }

  // Refresh the layout header's people/household count (see addMemberAction).
  if (!errorMessage) revalidatePath(`/trips/${tripId}`, "layout");
  redirect(
    errorMessage
      ? `${landing}${landing.includes("?") ? "&" : "?"}error=${encodeURIComponent(errorMessage)}`
      : landing,
  );
}

export async function rotateShareTokenAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  let errorMessage: string | null = null;
  try {
    await rotateShareToken(supabase, tripId);
  } catch {
    // Only the owner can reset the link; anyone else reaching this hit a
    // stale page or crafted the request.
    errorMessage = "Only the trip owner can reset the invite link";
  }

  redirect(
    errorMessage
      ? `${landing}${landing.includes("?") ? "&" : "?"}error=${encodeURIComponent(errorMessage)}`
      : landing,
  );
}

/**
 * The code's own reset, deliberately separate from the link's. They are
 * separate capability columns (0074) so resetting one never silently revokes
 * the other — someone who read the code out to the wrong room should be able
 * to change it without invalidating the link half the group already has in a
 * chat thread.
 */
export async function rotateInviteCodeAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  let errorMessage: string | null = null;
  try {
    await rotateInviteCode(supabase, tripId);
  } catch {
    errorMessage = "Only the trip owner can reset the invite code";
  }

  redirect(
    errorMessage
      ? `${landing}${landing.includes("?") ? "&" : "?"}error=${encodeURIComponent(errorMessage)}`
      : landing,
  );
}

export async function updateTripAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();

  const when = normaliseTripDates({
    precision: String(formData.get("date_precision") ?? "day"),
    start: String(formData.get("start_date") ?? ""),
    end: String(formData.get("end_date") ?? ""),
    month: String(formData.get("when_month") ?? ""),
    year: String(formData.get("when_year") ?? ""),
  });

  const location = String(formData.get("location") ?? "").trim() || null;
  const postcode = String(formData.get("postcode") ?? "").trim() || null;
  const type = String(formData.get("type") ?? "").trim() || null;
  const kind = formData.get("kind") === "event" ? "event" : "trip";
  const startTime = String(formData.get("start_time") ?? "").trim() || null;

  // An event is a single day — one date field, mirrored into end.
  if (kind === "event") when.end_date = when.start_date;

  // Clearing the name re-derives it, so a trip renamed by its details can be
  // handed back to the generator without inventing a separate "reset" button.
  // The edit form leaves the field empty while the name is ours, so saving an
  // untouched form keeps it ours and lets it follow the details.
  const typed = String(formData.get("name") ?? "").trim();
  const name =
    typed ||
    suggestTripName({
      location,
      type,
      start_date: when.start_date,
      end_date: when.end_date,
      precision: when.precision,
      kind,
    });

  if (!name) {
    redirect(
      `/trips/${tripId}/edit?error=` +
        encodeURIComponent(
          "Give it a name, or a location, type or date to name it from.",
        ),
    );
  }

  const back = `/trips/${tripId}`;
  await tryAction(back, () =>
    updateTrip(supabase, {
      trip_id: tripId,
      name,
      type,
      location,
      postcode,
      kind,
      start_time: startTime,
      name_is_auto: !typed,
      start_date: when.start_date,
      end_date: when.end_date,
      date_precision: when.precision,
    }),
  );

  redirect(back);
}

/**
 * Rename in place, without the trip to the edit page. This is the one thing
 * you reach for while adding items — the name is the label on the list you're
 * building — so the list screen offers it directly. Only the name moves: every
 * other detail is read back off the stored row and passed through updateTrip
 * untouched, so a rename can't disturb the dates, location or kind (and the
 * already-normalised dates never go back through normaliseTripDates). Same
 * name_is_auto rule as the edit form — an empty box keeps the name derived and
 * following the details, a typed name takes it over.
 */
export async function renameTripAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const back = returnTo(formData, tripId);
  const supabase = await requireUser();

  const trip = await getTrip(supabase, tripId);
  if (!trip) redirect(back);

  const typed = String(formData.get("name") ?? "").trim();
  const name =
    typed ||
    suggestTripName({
      location: trip.location,
      type: trip.type,
      start_date: trip.start_date,
      end_date: trip.end_date,
      precision: trip.date_precision,
      kind: trip.kind,
    });

  if (!name) {
    redirect(
      `${back}${back.includes("?") ? "&" : "?"}error=` +
        encodeURIComponent("Give it a name."),
    );
  }

  await tryAction(back, () =>
    updateTrip(supabase, {
      trip_id: tripId,
      name,
      type: trip.type,
      location: trip.location,
      postcode: trip.postcode,
      kind: trip.kind,
      start_time: trip.start_time,
      name_is_auto: !typed,
      start_date: trip.start_date,
      end_date: trip.end_date,
      date_precision: trip.date_precision,
    }),
  );

  // The group-trip pencil (TripTitle) renames without changing the URL, so the
  // redirect below lands back on the page it started on — which the router
  // would serve from cache, showing the old name until a manual reload. Bust
  // the whole trip subtree so the new name shows straight away. (The solo
  // screen changes ?rename off, so it refetches anyway; this is harmless
  // there.)
  revalidatePath(`/trips/${tripId}`, "layout");

  redirect(back);
}

export async function deleteTripAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();

  // On failure the trip still exists, so the banner belongs on the trip page
  // (home doesn't render ?error); success still lands on the dashboard.
  await tryAction(`/trips/${tripId}`, () => deleteTrip(supabase, tripId));

  redirect("/");
}

export async function updateMealAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const mealId = String(formData.get("meal_id"));
  const supabase = await requireUser();

  const { name, venuePostcode } = resolveMealNameAndVenue(formData);
  const landing = returnTo(formData, tripId);
  if (!name) {
    redirect(
      `${landing}${landing.includes("?") ? "&" : "?"}error=${encodeURIComponent("Meal name is required")}`,
    );
  }
  await tryAction(landing, () =>
    updateMeal(supabase, {
      meal_id: mealId,
      name,
      day: String(formData.get("day") ?? "").trim() || null,
      slot: (String(formData.get("slot") ?? "").trim() || null) as Meal["slot"],
      assigned_to: String(formData.get("assigned_to") ?? "").trim() || null,
      notes: String(formData.get("notes") ?? "").trim() || null,
      venue_postcode: venuePostcode,
    }),
  );

  redirect(landing);
}

export async function addMealIngredientsAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const mealId = String(formData.get("meal_id"));
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  const names = String(formData.get("ingredients") ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (names.length === 0) {
    redirect(landing);
  }

  await tryAction(landing, async () => {
    // "new" means the trip has no shopping list yet — make the canonical one.
    let listId = String(formData.get("list_id") ?? "").trim();
    if (!listId || listId === "new") {
      const list = await createList(supabase, tripId, "Food shopping", "shopping");
      listId = list.id;
    }

    await addMealIngredients(supabase, mealId, listId, names);
  });

  redirect(landing);
}

export async function addNextTimeNoteAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  const note = String(formData.get("note") ?? "").trim();
  if (note) {
    await tryAction(landing, () => addNextTimeNote(supabase, tripId, note));
  }

  redirect(landing);
}

export async function setNextTimeNoteDoneAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const noteId = String(formData.get("note_id"));
  const done = String(formData.get("done")) === "true";
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => setNextTimeNoteDone(supabase, noteId, done));

  redirect(landing);
}

export async function deleteNextTimeNoteAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const noteId = String(formData.get("note_id"));
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => deleteNextTimeNote(supabase, noteId));

  redirect(landing);
}

export async function setClaimReturnedAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const claimId = String(formData.get("claim_id"));
  const returned = String(formData.get("returned")) === "true";
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => setClaimReturned(supabase, claimId, returned));

  redirect(landing);
}

/** The borrowed-from-outside half of the unified wrap-up return list (0088). */
export async function setItemBorrowedReturnedAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const itemId = String(formData.get("item_id"));
  const returned = String(formData.get("returned")) === "true";
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () =>
    setItemBorrowedReturned(supabase, itemId, returned),
  );

  redirect(landing);
}

export async function setDebriefNoteAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const noteIdRaw = formData.get("note_id");
  const noteId = noteIdRaw ? String(noteIdRaw) : null;
  const supabase = await requireUser();

  const landing = returnTo(formData, tripId);
  await tryAction(landing, () => setDebriefNote(supabase, tripId, noteId));

  redirect(landing);
}

export async function cloneTripAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();

  const when = normaliseTripDates({
    precision: String(formData.get("date_precision") ?? "day"),
    start: String(formData.get("start_date") ?? ""),
    end: String(formData.get("end_date") ?? ""),
    month: String(formData.get("when_month") ?? ""),
    year: String(formData.get("when_year") ?? ""),
  });

  const location = String(formData.get("location") ?? "").trim() || null;
  // A clone keeps the source's kind (the RPC copies it); the hidden field is
  // only here so the auto-name fallback and the error copy read right.
  const kind = formData.get("kind") === "event" ? "event" : "trip";
  if (kind === "event") when.end_date = when.start_date;
  const typedName = String(formData.get("name") ?? "").trim();
  const name =
    typedName ||
    suggestTripName({
      location,
      type: String(formData.get("type") ?? "").trim() || null,
      start_date: when.start_date,
      end_date: when.end_date,
      precision: when.precision,
      kind,
    });

  if (!name) {
    redirect(
      `/trips/${tripId}?error=` +
        encodeURIComponent(`Give the next ${kind} a name or a date.`),
    );
  }

  let newTripId = "";
  let isGroupTrip = false;
  await tryAction(`/trips/${tripId}`, async () => {
    const trip = await cloneTrip(supabase, tripId, {
      name,
      location,
      name_is_auto: !typedName,
      start_date: when.start_date,
      end_date: when.end_date,
      date_precision: when.precision,
    });
    newTripId = trip.id;
    const newMembers = await getTripMembers(supabase, newTripId);
    isGroupTrip = newMembers.filter((m) => !m.is_dependent).length > 1;
  });

  // A repeat trip is exactly the moment a crew grows — same again, but maybe
  // Sophie's partner comes this time. Land straight on People (rather than
  // Lists) only when there's a crew to manage; a solo repeat trip has no one
  // to invite yet, and /people isn't reachable from a hidden tab bar there.
  redirect(
    isGroupTrip ? `/trips/${newTripId}/people?cloned=1` : `/trips/${newTripId}`,
  );
}

export async function acceptGearSuggestionAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const personGearId = String(formData.get("person_gear_id"));
  const tripMemberId = String(formData.get("trip_member_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  const back = returnTo(formData, tripId);
  await tryAction(back, () =>
    acceptGearSuggestion(supabase, tripId, personGearId, tripMemberId, listId),
  );

  redirect(back);
}

export async function saveListAsTemplateAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    redirect(`/trips/${tripId}?error=Template name is required`);
  }

  const back = `/trips/${tripId}`;
  await tryAction(back, () =>
    saveListAsTemplate(
      supabase,
      listId,
      name,
      String(formData.get("description") ?? "").trim() || null,
    ),
  );

  redirect(back);
}

export async function publishListAsTemplateAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    redirect(`/trips/${tripId}?error=Template name is required`);
  }

  const back = `/trips/${tripId}`;
  await tryAction(back, () =>
    publishListAsTemplate(
      supabase,
      listId,
      name,
      String(formData.get("description") ?? "").trim() || null,
    ),
  );

  redirect(back);
}

/**
 * The further, separate step beyond "…and share it": put an already
 * in-app-public template on the open web (see 0055). Owner-only, enforced in
 * the RPC; the UI never offers it before the in-app publish has happened.
 */
export async function publishTemplateToWebAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const templateId = String(formData.get("template_id"));
  const supabase = await requireUser();

  const back = returnTo(formData, tripId);
  await tryAction(back, () => publishTemplateToWeb(supabase, templateId));

  redirect(back);
}

export async function applyTemplateToTripAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const templateId = String(formData.get("template_id"));
  const supabase = await requireUser();

  const back = `/trips/${tripId}`;
  await tryAction(back, () =>
    applyTemplateToTrip(
      supabase,
      tripId,
      templateId,
      String(formData.get("list_name") ?? "").trim() || null,
      String(formData.get("subgroup_id") ?? "").trim() || null,
    ),
  );

  redirect(back);
}

/**
 * Saying something on an item, an ask, a meal, or the trip itself.
 *
 * The anchor rides in the form rather than the URL because the same action
 * serves all four surfaces; the RPC re-checks that whatever was named really
 * belongs to this trip, so a tampered hidden input buys nothing.
 *
 * Badges live in the trip layout, so every message mutation revalidates the
 * layout and not just the page it was posted from.
 */
export async function postMessageAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  const body = String(formData.get("body") ?? "").trim();
  // An empty box is a mis-tap, not an error worth a red banner.
  if (!body) redirect(landing);

  const anchorOf = (name: string) =>
    String(formData.get(name) ?? "").trim() || null;

  await tryAction(landing, () =>
    postMessage(supabase, tripId, body, {
      itemId: anchorOf("item_id"),
      askId: anchorOf("ask_id"),
      mealId: anchorOf("meal_id"),
    }),
  );
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function deleteMessageAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const messageId = String(formData.get("message_id"));
  const supabase = await requireUser();
  const landing = returnTo(formData, tripId);

  await tryAction(landing, () => deleteMessage(supabase, messageId));
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}
