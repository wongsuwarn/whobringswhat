/**
 * One-off test accounts for /ops to exclude from growth numbers, for
 * accounts that don't follow the founder's own plus-address convention
 * (a `+tag` variant of FOUNDER_EMAIL — handled automatically, no need to
 * list those here).
 *
 * Kept out of the repo, since they're real people's addresses: set
 * OPS_EXCLUDED_TEST_EMAILS (comma-separated) in the Vercel Production
 * environment, or in your own .env.local. Unset means no extra exclusions.
 */
export const EXCLUDED_TEST_EMAILS: string[] = (
  process.env.OPS_EXCLUDED_TEST_EMAILS ?? ""
)
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);
