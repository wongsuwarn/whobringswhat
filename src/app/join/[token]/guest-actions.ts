"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { deleteGuestRsvp, resolveGuestSecret, rsvpDinnerGuest } from "@/lib/data/trips";
import { DINNER_NEED_MAX } from "@/lib/dinner";
import { mintGuestSecret, readGuestSecret, writeGuestSecret } from "@/lib/guest-cookie";

function needsFrom(formData: FormData): string[] {
  const lines = String(formData.get("needs") ?? "")
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.slice(0, 12).map((line) => [...line].slice(0, DINNER_NEED_MAX).join(""));
}

function extras(raw: FormDataEntryValue | null): number {
  const n = Number.parseInt(String(raw ?? "0"), 10);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(30, n);
}

export async function guestRsvpAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const attendance = formData.get("attendance") === "probably" ? "probably" : "in";
  const posted = String(formData.get("secret") ?? "").trim();
  const secret =
    posted.length >= 32 && posted.length <= 128
      ? posted
      : ((await readGuestSecret()) ?? mintGuestSecret());
  const supabase = await createClient();
  try {
    await rsvpDinnerGuest(supabase, {
      share_token: token,
      secret,
      name,
      attendance,
      extra_adults: extras(formData.get("extra_adults")),
      extra_kids: extras(formData.get("extra_kids")),
      needs: needsFrom(formData),
    });
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message = err instanceof Error ? err.message : "Couldn't save that";
    redirect(`/join/${token}?error=${encodeURIComponent(message)}`);
  }
  await writeGuestSecret(secret);
  redirect(`/guest/${secret}`);
}

export async function deleteGuestRsvpAction(formData: FormData) {
  const secret = String(formData.get("secret") ?? "");
  await removeGuestRsvp(secret);
}

/** The route param is the capability. The page binds it; the body does not. */
export async function updateGuestRsvp(secret: string, shareToken: string, formData: FormData) {
  if (secret.length < 32 || secret.length > 128) redirect("/");
  const name = String(formData.get("name") ?? "").trim();
  const attendance = formData.get("attendance") === "probably" ? "probably" : "in";
  const supabase = await createClient();
  try {
    await rsvpDinnerGuest(supabase, {
      share_token: shareToken,
      secret,
      name,
      attendance,
      extra_adults: extras(formData.get("extra_adults")),
      extra_kids: extras(formData.get("extra_kids")),
      needs: needsFrom(formData),
    });
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message = err instanceof Error ? err.message : "Couldn't save that";
    redirect(`/guest/${secret}?error=${encodeURIComponent(message)}`);
  }
  await writeGuestSecret(secret);
  redirect(`/guest/${secret}`);
}

export async function removeGuestRsvp(secret: string) {
  if (secret.length < 32 || secret.length > 128) redirect("/");
  const supabase = await createClient();
  const known = await resolveGuestSecret(supabase, secret);
  try {
    await deleteGuestRsvp(supabase, secret);
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    redirect(`/guest/${secret}?error=${encodeURIComponent("Couldn't remove that")}`);
  }
  if (known?.share_token) redirect(`/join/${known.share_token}`);
  redirect("/");
}
