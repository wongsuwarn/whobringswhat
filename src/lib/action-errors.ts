import { redirect } from "next/navigation";

/**
 * Run a mutation; if it throws, land back where the user acted with the
 * message in `?error=` instead of falling through to the error boundary.
 * RPC failures here are rare (the UI hides controls that would be refused)
 * but not impossible — a stale page after someone was removed from the trip,
 * a race, a crafted request — and a banner on the page you were on beats a
 * full-screen "something went wrong".
 *
 * Next's own redirect() works by throwing; the digest check lets it through.
 */
export async function tryAction(
  landing: string,
  fn: () => Promise<unknown>,
): Promise<void> {
  try {
    await fn();
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message =
      err instanceof Error && err.message
        ? err.message
        : "That didn't save — try again";
    redirect(
      `${landing}${landing.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`,
    );
  }
}
