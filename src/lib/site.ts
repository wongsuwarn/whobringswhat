import { headers } from "next/headers";

/**
 * The address to read out alongside an invite code — "wepacktogether.com/join".
 * A code is useless without one: the person saying it out loud has to be able
 * to say where it goes, and nobody guesses a path.
 *
 * NEXT_PUBLIC_SITE_URL is the canonical identity when it's set (production),
 * so a preview deployment's own hostname never ends up being read aloud as
 * the product's address. Falls back to the request's host, which is what
 * makes this read correctly in local dev over Tailscale.
 */
export async function joinCodeAddress(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) {
    return `${configured.replace(/^https?:\/\//, "").replace(/\/+$/, "")}/join`;
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return host ? `${host}/join` : "/join";
}

/**
 * Full, clickable join link for a per-member invite token — the same
 * `/join/[token]` route the share link already uses (see 0097), just keyed
 * on trip_members.invite_token instead of trips.share_token. Falls back to
 * localhost the same way NEXT_PUBLIC_SITE_URL is used elsewhere (e.g.
 * ShareDigestSection) for a dev environment with no site URL configured.
 */
export function memberInviteUrl(token: string): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return `${configured.replace(/\/+$/, "")}/join/${token}`;
}
