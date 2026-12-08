"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

/**
 * `next` lets auth resume an interrupted journey — most importantly a join
 * link: /join/<token> sends people here and needs them back afterwards.
 * Only app-relative paths are honoured, so the param can't bounce anyone
 * off-site.
 */
function safeNext(formData: FormData): string | null {
  const next = String(formData.get("next") ?? "").trim();
  return next.startsWith("/") && !next.startsWith("//") ? next : null;
}

export async function signIn(formData: FormData) {
  const email = String(formData.get("email"));
  const password = String(formData.get("password"));
  const next = safeNext(formData);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    const params = new URLSearchParams({ error: error.message });
    if (next) params.set("next", next);
    redirect(`/login?${params}`);
  }

  redirect(next ?? "/");
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email"));
  const password = String(formData.get("password"));
  const next = safeNext(formData);

  // Confirmation links come back through /auth/confirm so the session gets
  // exchanged and the ?next journey resumes.
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const confirmParams = next ? `?next=${encodeURIComponent(next)}` : "";

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/confirm${confirmParams}`,
    },
  });

  if (error) {
    const params = new URLSearchParams({ error: error.message });
    if (next) params.set("next", next);
    redirect(`/signup?${params}`);
  }

  // With email confirmation switched off Supabase returns a live session and
  // the journey continues immediately; otherwise fall back to the
  // check-your-email stop, keeping `next` so login can still resume it.
  if (data.session) {
    redirect(next ?? "/");
  }

  // Supabase deliberately returns an obfuscated success (no error) when the
  // email already belongs to a confirmed account, to avoid letting signup
  // double as an account-enumeration check. It's still tellable apart: a
  // genuine new signup gets one identity back, an existing account gets
  // none.
  if (data.user && data.user.identities?.length === 0) {
    const params = new URLSearchParams({
      message: "That email already has an account — sign in instead, or reset your password.",
    });
    if (next) params.set("next", next);
    redirect(`/login?${params}`);
  }

  const params = new URLSearchParams({
    message: "Check your email to confirm your account",
  });
  if (next) params.set("next", next);
  redirect(`/login?${params}`);
}

export async function signInWithGoogle(formData: FormData) {
  const next = safeNext(formData);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  // /auth/confirm already knows how to exchange a PKCE ?code= for a session
  // and resume ?next= — the same landing spot email links use.
  const redirectTo = `${origin}/auth/confirm${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });

  if (error || !data.url) {
    const params = new URLSearchParams({
      error: error?.message ?? "Couldn't start Google sign-in",
    });
    if (next) params.set("next", next);
    redirect(`/login?${params}`);
  }

  redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) {
    redirect(`/forgot-password?error=${encodeURIComponent("Enter your email address")}`);
  }

  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;

  const supabase = await createClient();
  // Whatever Supabase returns here — sent, no such account, rate-limited —
  // the visitor sees the same thing. Telling those apart would turn this
  // form into a way to find out who has an account.
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=%2Freset-password`,
  });

  redirect("/forgot-password?sent=1");
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Only reachable with the session a recovery-link click establishes —
  // an expired or already-used link leaves no session to update.
  if (!user) {
    redirect(
      `/forgot-password?error=${encodeURIComponent("That link's expired — request a new one.")}`,
    );
  }

  if (password.length < 6) {
    redirect(
      `/reset-password?error=${encodeURIComponent("Password must be at least 6 characters")}`,
    );
  }
  if (password !== confirm) {
    redirect(`/reset-password?error=${encodeURIComponent("Those passwords don't match")}`);
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    redirect(`/reset-password?error=${encodeURIComponent(error.message)}`);
  }

  redirect("/");
}
