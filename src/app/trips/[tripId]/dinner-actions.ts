"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { tryAction } from "@/lib/action-errors";
import { safeReturnTo } from "@/lib/return-to";
import { createClient } from "@/lib/supabase/server";
import {
  copySavedDietaryNeeds,
  dropDinnerRole,
  setKeepDietaryNeeds,
  setMemberAttendance,
  takeDinnerRole,
  updateDinnerDetails,
} from "@/lib/data/trips";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

function landing(formData: FormData, tripId: string): string {
  return safeReturnTo(String(formData.get("return_to") ?? "")) ?? `/trips/${tripId}`;
}

function extras(raw: FormDataEntryValue | null): number {
  const n = Number.parseInt(String(raw ?? "0"), 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(30, n);
}

export async function setAttendanceAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  const attendance = formData.get("attendance") === "probably" ? "probably" : "in";
  const supabase = await requireUser();
  const back = landing(formData, tripId);
  await tryAction(back, () =>
    setMemberAttendance(
      supabase,
      memberId,
      attendance,
      extras(formData.get("extra_adults")),
      extras(formData.get("extra_kids")),
    ),
  );
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}

export async function updateDinnerDetailsAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();
  const back = landing(formData, tripId);
  const idea = String(formData.get("idea") ?? "").trim();
  const venue = String(formData.get("venue") ?? "").trim();
  const notes = String(formData.get("venue_notes") ?? "");
  const date = String(formData.get("start_date") ?? "").trim();
  const time = String(formData.get("start_time") ?? "").trim();
  const maxRaw = String(formData.get("max_headcount") ?? "").trim();
  const ovenRaw = String(formData.get("oven_count") ?? "").trim();
  const max = maxRaw === "" ? null : Number.parseInt(maxRaw, 10);
  const oven = ovenRaw === "" ? null : Number.parseInt(ovenRaw, 10);
  await tryAction(back, () =>
    updateDinnerDetails(supabase, {
      trip_id: tripId,
      idea: idea || null,
      venue: venue || null,
      venue_notes: notes,
      oven_count: oven,
      max_headcount: max,
      unset_max: maxRaw === "",
      start_date: date || null,
      unset_date: date === "",
      start_time: time || null,
      unset_time: time === "",
    }),
  );
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}

export async function takeDinnerRoleAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const kind = formData.get("role_kind") === "custom" ? "custom" : "backstop";
  const course = String(formData.get("course") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim();
  const supabase = await requireUser();
  const back = landing(formData, tripId);
  await tryAction(back, () =>
    takeDinnerRole(supabase, {
      trip_id: tripId,
      role_kind: kind,
      course: course && course !== "whole" ? course : null,
      label: label || null,
    }),
  );
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}

export async function dropDinnerRoleAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const roleId = String(formData.get("role_id"));
  const supabase = await requireUser();
  const back = landing(formData, tripId);
  await tryAction(back, () => dropDinnerRole(supabase, roleId));
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}

export async function setKeepDietaryNeedsAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  const keep = formData.get("keep") === "1";
  const supabase = await requireUser();
  const back = landing(formData, tripId);
  await tryAction(back, () => setKeepDietaryNeeds(supabase, memberId, keep));
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}

export async function copySavedDietaryNeedsAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const memberId = String(formData.get("member_id"));
  const supabase = await requireUser();
  const back = landing(formData, tripId);
  await tryAction(back, () => copySavedDietaryNeeds(supabase, memberId));
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}
