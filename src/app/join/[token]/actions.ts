"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  adoptGuestRsvp,
  dinnerPublicFacts,
  joinTripViaMemberToken,
  joinTripViaToken,
} from "@/lib/data/trips";
import { clearGuestSecret, readGuestSecret } from "@/lib/guest-cookie";
import { landingAfterJoin } from "@/lib/join-landing";
import { joinTargetQuery, parseJoinTarget } from "@/lib/join-target";

export async function joinTripAction(formData: FormData) {
  const token = String(formData.get("token"));
  const memberId = String(formData.get("member_id") ?? "").trim();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const target = parseJoinTarget({
    item: String(formData.get("item") ?? "").trim() || undefined,
    list: String(formData.get("list") ?? "").trim() || undefined,
    ask: String(formData.get("ask") ?? "").trim() || undefined,
  });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(
      `/login?next=${encodeURIComponent(`/join/${token}${joinTargetQuery(target)}`)}`,
    );
  }

  try {
    const member = await joinTripViaToken(supabase, token, {
      memberId: memberId || undefined,
      displayName: displayName || undefined,
    });
    redirect(await landingAfterJoin(supabase, member, target));
  } catch (err) {
    // redirect() throws by design — let it through.
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message =
      err instanceof Error ? err.message : "Couldn't join this trip";
    redirect(`/join/${token}?error=${encodeURIComponent(message)}`);
  }
}

/**
 * The third join door — a per-member invite link (0097/0099). Same shape as
 * joinTripAction, its own action rather than a branch inside that one,
 * matching this codebase's "each door owns its own action" precedent
 * (joinTripAction vs joinTripByCodeAction) — the `token` here is
 * trip_members.invite_token, not trips.share_token, so it needs its own RPC
 * underneath even though the surrounding shape is identical.
 */
export async function joinTripViaMemberTokenAction(formData: FormData) {
  const token = String(formData.get("token"));
  const memberId = String(formData.get("member_id") ?? "").trim();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const target = parseJoinTarget({
    item: String(formData.get("item") ?? "").trim() || undefined,
    list: String(formData.get("list") ?? "").trim() || undefined,
    ask: String(formData.get("ask") ?? "").trim() || undefined,
  });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(
      `/login?next=${encodeURIComponent(`/join/${token}${joinTargetQuery(target)}`)}`,
    );
  }

  try {
    const member = await joinTripViaMemberToken(supabase, token, {
      memberId: memberId || undefined,
      displayName: displayName || undefined,
    });
    redirect(await landingAfterJoin(supabase, member, target));
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message =
      err instanceof Error ? err.message : "Couldn't join this trip";
    redirect(`/join/${token}?error=${encodeURIComponent(message)}`);
  }
}

/**
 * The signed-in guest asked to attach this device's reply to their account.
 * Joining does not do this. The share token is the dinner the page is for,
 * so a cookie from another dinner cannot be adopted here.
 */
export async function linkGuestRsvpAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/join/${token}`)}`);
  }
  const secret = await readGuestSecret();
  if (!secret) {
    redirect(
      `/join/${token}?error=${encodeURIComponent("That reply is no longer on this device")}`,
    );
  }
  try {
    await adoptGuestRsvp(supabase, secret, token);
    await clearGuestSecret();
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message = err instanceof Error ? err.message : "Couldn't link that reply";
    redirect(`/join/${token}?error=${encodeURIComponent(message)}`);
  }
  const facts = await dinnerPublicFacts(supabase, token);
  if (facts?.trip_id) redirect(`/trips/${facts.trip_id}`);
  redirect(`/join/${token}`);
}

/** "Not me" drops the cookie and leaves the guest row where it is. */
export async function dismissGuestRsvpAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  await clearGuestSecret();
  redirect(`/join/${token}`);
}
