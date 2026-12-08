const RESEND_API_URL = "https://api.resend.com/emails";
const FROM_ADDRESS = "Who Brings What <hello@wepacktogether.com>";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sends a per-member invite email via Resend's REST API directly — a raw
 * fetch call rather than the Resend SDK, since this is a one-call
 * integration and the app has no other email-sending code to share an SDK
 * dependency with (see AGENTS.md).
 *
 * Always throws on failure (missing key, network error, non-2xx response)
 * rather than swallowing anything itself — callers must wrap this in their
 * own try/catch, since a failed send must never block the member it's for
 * from being created (matches this codebase's tryAction convention).
 */
export async function sendMemberInviteEmail(params: {
  email: string;
  memberName: string;
  tripName: string;
  inviteUrl: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not configured");

  const memberName = escapeHtml(params.memberName);
  const tripName = escapeHtml(params.tripName);
  const inviteUrl = escapeHtml(params.inviteUrl);

  // email-copy-tone (wpt-invite-by-email-scope captain-decisions.md):
  // drafted here in this app's own voice — plain, warm, concrete, British —
  // matching JoinCard's "You're invited" framing, the closest existing
  // precedent, and the "no account needed to have a look first" line
  // already used on the join page itself (both true of this door too:
  // JoinCard renders pre-sign-in regardless of which token resolved it).
  const subject = `You're invited to ${params.tripName}`;
  const html = `
    <div style="font-family: 'Hanken Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #f3f0e8; color: #20282d;">
      <p style="margin: 0 0 28px; font-family: Newsreader, Georgia, 'Times New Roman', serif; font-size: 20px; font-weight: 600; color: #20282d;">We Pack Together</p>
      <p style="font-size: 15px; line-height: 1.5;">Hi ${memberName},</p>
      <p style="font-size: 15px; line-height: 1.5;">
        You&#39;ve been added to <strong>${tripName}</strong> on We Pack
        Together &mdash; a shared list for who&#39;s bringing what.
      </p>
      <p style="margin: 28px 0;">
        <a
          href="${inviteUrl}"
          style="display: inline-block; background: #4f7085; color: #ffffff; padding: 12px 24px; border-radius: 999px; text-decoration: none; font-weight: 600; font-size: 14px;"
        >
          Join ${tripName}
        </a>
      </p>
      <p style="font-size: 13.5px; line-height: 1.5; color: #59666d;">
        Tap the link to see what&#39;s already sorted and say what
        you&#39;ll bring &mdash; no account needed to have a look first.
      </p>
      <p style="font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #656f74; margin-top: 32px;">We Pack Together</p>
    </div>
  `.trim();
  const text = [
    `Hi ${params.memberName},`,
    `You've been added to ${params.tripName} on We Pack Together — a shared list for who's bringing what.`,
    `Join here: ${params.inviteUrl}`,
    `See what's already sorted and say what you'll bring — no account needed to have a look first.`,
  ].join("\n\n");

  const res = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from: FROM_ADDRESS,
      to: [params.email],
      subject,
      html,
      text,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend send failed (${res.status}): ${body}`);
  }
}
