import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LogoLockup } from "@/components/Logo";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";
import { PasswordInput } from "@/components/PasswordInput";
import { SubmitButton } from "@/components/SubmitButton";
import { updatePassword } from "../login/actions";

/**
 * Only reachable via the session a recovery-link click establishes — there
 * is no other way in. The action re-checks this independently, since a
 * server action is directly callable regardless of which page rendered it.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(
      `/forgot-password?error=${encodeURIComponent("That link's expired — request a new one.")}`,
    );
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="kit-page dinner grow bg-paper px-6 py-16"
    >
      <ViewTransitionOptIn />
      <div className="mx-auto w-full max-w-sm">
        <header>
          <span className="vt-brand inline-flex">
            <LogoLockup size={22} />
          </span>
          <h1 className="mt-4 font-display text-statement font-semibold text-ink">
            Choose a new password
          </h1>
          <p className="mt-2 text-read text-faint">For {user.email}</p>
        </header>

        {error && (
          <p className="mt-6 border-y border-amber-line bg-amber-soft px-4 py-3 text-read text-amber-deep">
            {error}
          </p>
        )}

        <form action={updatePassword} className="mt-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-password" className="stencil text-faint">
              New password
            </label>
            <PasswordInput
              id="new-password"
              name="password"
              required
              minLength={6}
              autoComplete="new-password"
              className="border border-rule-strong bg-surface px-3.5 py-2.5 text-[15px] text-ink focus:border-pine focus:outline-none"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="confirm-password" className="stencil text-faint">
              Confirm password
            </label>
            <PasswordInput
              id="confirm-password"
              name="confirm"
              required
              minLength={6}
              autoComplete="new-password"
              className="border border-rule-strong bg-surface px-3.5 py-2.5 text-[15px] text-ink focus:border-pine focus:outline-none"
            />
          </div>
          <SubmitButton className="mt-2 rounded-full bg-pine px-4 py-3 text-[15px] font-semibold text-white hover:bg-pine-deep">
            Set new password
          </SubmitButton>
        </form>
      </div>
    </main>
  );
}
