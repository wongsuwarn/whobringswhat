import Link from "next/link";
import { LogoLockup } from "@/components/Logo";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";
import { PageFooter } from "@/components/PageFooter";
import { SubmitButton } from "@/components/SubmitButton";
import { requestPasswordReset } from "../login/actions";

/**
 * The escape hatch email/password sign-in didn't have: request a recovery
 * link. The confirmation screen is identical whether or not the address has
 * an account — resetPasswordForEmail's own response is never surfaced, so
 * this page can't be used to find out who's signed up here.
 */
export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string; next?: string }>;
}) {
  const { error, sent, next } = await searchParams;
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";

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
            Reset your password
          </h1>
          <p className="mt-2 text-read text-faint">
            Remembered it after all?{" "}
            <Link
              href={loginHref}
              className="font-medium text-pine underline underline-offset-2"
            >
              Log in
            </Link>
          </p>
        </header>

        {error && (
          <p className="mt-6 border-y border-amber-line bg-amber-soft px-4 py-3 text-read text-amber-deep">
            {error}
          </p>
        )}

        {sent ? (
          <p className="mt-6 border-y border-hairline-strong bg-pine-soft px-4 py-3 text-read text-pine-deep">
            If that address has an account, a reset link is on its way — good
            for one use, and it&apos;ll expire before long.
          </p>
        ) : (
          <form
            action={requestPasswordReset}
            className="mt-6 flex flex-col gap-4"
          >
            <label className="flex flex-col gap-1.5">
              <span className="stencil text-faint">Email</span>
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                className="border border-rule-strong bg-surface px-3.5 py-2.5 text-[15px] text-ink focus:border-pine focus:outline-none"
              />
            </label>
            <SubmitButton className="mt-2 rounded-full bg-pine px-4 py-3 text-[15px] font-semibold text-white hover:bg-pine-deep">
              Send reset link
            </SubmitButton>
          </form>
        )}

        <PageFooter tone="marketing" />
      </div>
    </main>
  );
}
