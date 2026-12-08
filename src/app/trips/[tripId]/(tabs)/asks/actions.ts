"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { tryAction } from "@/lib/action-errors";
import { createClient } from "@/lib/supabase/server";
import { postAsk, closeAsk, resolveAsk } from "@/lib/data/asks";
import { addItem } from "@/lib/data/trips";
import type { AskDirection, AskKind } from "@/types/models";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

/**
 * The badge (open asks others posted) lives in the trip layout, so every ask
 * mutation has to revalidate the layout, not just this page.
 */
function landingFor(tripId: string) {
  return `/trips/${tripId}/asks`;
}

export async function postAskAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();
  const landing = landingFor(tripId);

  const direction = String(formData.get("direction") ?? "") as AskDirection;
  const kind = String(formData.get("kind") ?? "thing") as AskKind;
  const title = String(formData.get("title") ?? "").trim();
  if (direction !== "want" && direction !== "spare") {
    redirect(`${landing}?error=Pick want or spare`);
  }
  if (!title) redirect(`${landing}?error=Say what it is`);

  // Quantity is meaningful for a thing ("spare ×2"); a capacity ask has none.
  const qtyRaw = Number(formData.get("quantity"));
  const quantity =
    kind === "thing" && Number.isFinite(qtyRaw) && qtyRaw > 1
      ? Math.floor(qtyRaw)
      : null;
  const note = String(formData.get("note") ?? "").trim() || null;

  await tryAction(landing, () =>
    postAsk(supabase, tripId, direction, kind, title, quantity, note),
  );
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function closeAskAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();
  const landing = landingFor(tripId);
  const askId = String(formData.get("ask_id"));

  await tryAction(landing, () => closeAsk(supabase, askId));
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

export async function resolveAskAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();
  const landing = landingFor(tripId);
  const askId = String(formData.get("ask_id"));
  // A whole-group list for a thing; empty for capacity. The RPC re-checks that
  // it really is whole-group before writing a claim on someone's behalf.
  const listId = String(formData.get("list_id") ?? "").trim() || null;

  await tryAction(landing, () => resolveAsk(supabase, askId, listId));
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}

/**
 * The dead end for a want nobody could fill: turn it into a real item to bring
 * (an *unclaimed* need, added to a whole-group list) and close the ask. This
 * is the handoff that keeps a want-ask distinct from just adding an item —
 * you reach for it only once the group's spares have come up empty.
 */
export async function convertAskToItemAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const supabase = await requireUser();
  const landing = landingFor(tripId);
  const askId = String(formData.get("ask_id"));
  const listId = String(formData.get("list_id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const qtyRaw = Number(formData.get("quantity"));
  const quantity = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.floor(qtyRaw) : 1;

  await tryAction(landing, async () => {
    await addItem(supabase, {
      list_id: listId,
      name: title,
      category: null,
      quantity_needed: quantity,
      notes: null,
    });
    await closeAsk(supabase, askId);
  });
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(landing);
}
