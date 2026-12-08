"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createDemoDinner, createDemoEvent, createDemoTrip } from "@/lib/data/trips";

/**
 * Builds the sample trip and drops you straight into it.
 *
 * Deliberately an action rather than something the empty home does while
 * rendering: a page render shouldn't have side effects, and nobody should
 * find rows in their account they didn't ask for.
 */
export async function createDemoTripAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const trip = await createDemoTrip(supabase);
  redirect(`/trips/${trip.id}`);
}

/** Friendsgiving sample. Same "only when asked" rule as the other two. */
export async function createDemoDinnerAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const dinner = await createDemoDinner(supabase);
  redirect(`/trips/${dinner.id}`);
}

/** The event twin of the above — a single-day barbecue. Same reasoning. */
export async function createDemoEventAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const event = await createDemoEvent(supabase);
  redirect(`/trips/${event.id}`);
}
