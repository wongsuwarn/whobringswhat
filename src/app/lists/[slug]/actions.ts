"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { tryAction } from "@/lib/action-errors";
import { applyTemplateToTrip, createTrip } from "@/lib/data/trips";

/**
 * The fork: a stranger (or a signed-in user) turns a web-published list into
 * a trip of their own. Signed out, the journey detours through login with
 * this page as the return address — same `next=` mechanism as joining, no
 * deeper target needed since the destination is always this flat page.
 */
export async function startTripFromTemplateAction(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const slug = String(formData.get("slug"));
  if (!user) redirect(`/login?next=${encodeURIComponent(`/lists/${slug}`)}`);

  const templateId = String(formData.get("template_id"));
  const tripName = String(formData.get("trip_name") ?? "").trim();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const back = `/lists/${slug}`;
  if (!tripName || !displayName) {
    redirect(`${back}?error=${encodeURIComponent("Give the trip a name, and tell it yours.")}`);
  }

  await tryAction(back, async () => {
    const trip = await createTrip(supabase, {
      name: tripName,
      type: null,
      start_date: null,
      end_date: null,
      display_name: displayName,
    });
    const list = await applyTemplateToTrip(supabase, trip.id, templateId, null);
    redirect(`/trips/${trip.id}/lists/${list.id}`);
  });
}
