"use server";

import { redirect } from "next/navigation";
import { tryAction } from "@/lib/action-errors";
import { createClient } from "@/lib/supabase/server";
import {
  addMyGear,
  deleteMyGear,
  setMyGearPhoto,
  setMyGearShared,
  updateMyGear,
} from "@/lib/data/gear";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

export async function addMyGearAction(formData: FormData) {
  const supabase = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim() || null;
  if (!name) redirect(`/gear?error=${encodeURIComponent("Name is required")}`);

  await tryAction("/gear", () => addMyGear(supabase, name, category));
  redirect("/gear");
}

export async function updateMyGearAction(formData: FormData) {
  const supabase = await requireUser();
  const id = String(formData.get("id"));
  const name = String(formData.get("name") ?? "").trim();
  const category = String(formData.get("category") ?? "").trim() || null;
  if (!name) {
    redirect(`/gear/${id}/edit?error=${encodeURIComponent("Name is required")}`);
  }
  // Present only when GearEditForms carried along an in-progress photo-URL
  // paste — absent (not empty) means "leave the photo alone".
  const photoUrlField = formData.get("photo_url");

  await tryAction(`/gear/${id}/edit`, async () => {
    await updateMyGear(supabase, id, name, category);
    if (photoUrlField !== null) {
      await setMyGearPhoto(supabase, id, null, String(photoUrlField).trim() || null);
    }
  });
  redirect("/gear");
}

export async function deleteMyGearAction(formData: FormData) {
  const supabase = await requireUser();
  const id = String(formData.get("id"));

  await tryAction("/gear", () => deleteMyGear(supabase, id));
  redirect("/gear");
}

export async function setMyGearSharedAction(formData: FormData) {
  const supabase = await requireUser();
  const id = String(formData.get("id"));
  const shared = String(formData.get("shared")) === "true";

  await tryAction("/gear", () => setMyGearShared(supabase, id, shared));
  redirect("/gear");
}

// Paste-a-URL and "remove photo" — no JS needed for either, unlike the
// upload flow (GearPhotoUpload), which calls set_my_gear_photo directly
// from the browser since a Server Action can't take the raw file bytes.
export async function setMyGearPhotoAction(formData: FormData) {
  const supabase = await requireUser();
  const id = String(formData.get("id"));
  const photoUrl = String(formData.get("photo_url") ?? "").trim() || null;
  // GearEditForms always mirrors the live name/category into this form, so
  // this catches an in-progress edit that hasn't hit its own Save yet.
  const nameField = formData.get("name");
  const categoryField = formData.get("category");

  await tryAction("/gear", async () => {
    await setMyGearPhoto(supabase, id, null, photoUrl);
    if (nameField !== null) {
      const name = String(nameField).trim();
      if (!name) {
        redirect(`/gear/${id}/edit?error=${encodeURIComponent("Name is required")}`);
      }
      const category = String(categoryField ?? "").trim() || null;
      await updateMyGear(supabase, id, name, category);
    }
  });
  redirect("/gear");
}
