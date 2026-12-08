"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { normalizeInviteCode } from "@/lib/invite-code";
import { joinByCodeWithRecovery } from "@/lib/join-by-code";
import { carriedName, writeJoinFlash } from "@/lib/join-flash";
import { landingAfterJoin } from "@/lib/join-landing";
import { joinTargetSuffix, parseJoinTarget } from "@/lib/join-target";

/**
 * The code flow's counterpart to joinTripAction. Same shape, same order —
 * both delegate to the same shared join body in SQL (join_trip_member_internal,
 * 0074), so idempotence and the never-a-dependent rule are identical whichever
 * door someone came through — and to the same `landingAfterJoin`, so the
 * gap-first first-contribution landing is identical too.
 *
 * Unlike the link doors it can need a second try: since 0127 the join only
 * counts a recent resolve of this same code, and a form opened before that,
 * or a second invite resolved in another tab since, has none. That recovery
 * lives in joinByCodeWithRecovery. Whatever still fails, the typed name goes
 * back to the form with the error instead of being dropped.
 *
 * Both go back through a short-lived private cookie (join-flash.ts), not the
 * URL: the typed name, so it stays out of browser history, logs and copied
 * links; and the recovery's own outcome when the code itself has stopped
 * working, so the page shows it without resolving the code a second time.
 * One submit costs at most one counted attempt. Each submit gets its own
 * note, and its redirect carries only that note's id (`f=`), so two tabs
 * submitting at once never read each other's.
 */
export async function joinTripByCodeAction(formData: FormData) {
  const code = normalizeInviteCode(String(formData.get("code") ?? ""));
  const memberId = String(formData.get("member_id") ?? "").trim();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const target = parseJoinTarget({
    item: String(formData.get("item") ?? "").trim() || undefined,
    list: String(formData.get("list") ?? "").trim() || undefined,
    ask: String(formData.get("ask") ?? "").trim() || undefined,
  });
  const here = `/join?code=${encodeURIComponent(code)}${joinTargetSuffix(target)}`;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(here)}`);
  }

  try {
    const result = await joinByCodeWithRecovery(supabase, code, {
      memberId: memberId || undefined,
      displayName: displayName || undefined,
    });
    // The code itself has stopped working (rotated or cleared since the page
    // rendered), or the account is throttled. The re-resolve already said
    // which: hand that to the join page, which explains either, rather than
    // letting it resolve (and count) the code again.
    if (result.status !== "joined") {
      const f = await writeJoinFlash({ code, userId: user.id, outcome: result.status });
      redirect(`${here}&f=${f}`);
    }
    redirect(await landingAfterJoin(supabase, result.member, target));
  } catch (err) {
    // redirect() throws by design — let it through.
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message =
      err instanceof Error ? err.message : "Couldn't join this trip";
    const back = `${here}&error=${encodeURIComponent(message)}`;
    const name = carriedName(displayName);
    if (name) {
      const f = await writeJoinFlash({ code, userId: user.id, name });
      redirect(`${back}&f=${f}`);
    }
    redirect(back);
  }
}
