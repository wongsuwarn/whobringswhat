import Link from "next/link";
import { LogoLockup } from "@/components/Logo";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";
import { PageFooter } from "@/components/PageFooter";
import { GoogleSignInButton, OrDivider } from "@/components/GoogleSignInButton";
import { PasswordInput } from "@/components/PasswordInput";
import { signIn } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string }>;
}) {
  const { error, message, next } = await searchParams;
  const signupHref = next
    ? `/signup?next=${encodeURIComponent(next)}`
    : "/signup";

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
            Log in
          </h1>
          <p className="mt-2 text-read text-faint">
            New here?{" "}
            <Link
              href={signupHref}
              className="font-medium text-pine underline underline-offset-2"
            >
              Create an account
            </Link>
          </p>
        </header>

        {message && (
          <p className="mt-6 border-y border-hairline-strong bg-pine-soft px-4 py-3 text-read text-pine-deep">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-6 border-y border-amber-line bg-amber-soft px-4 py-3 text-read text-amber-deep">
            {error}
          </p>
        )}

        <div className="mt-8">
          <GoogleSignInButton next={next} />
        </div>

        <div className="mt-5">
          <OrDivider />
        </div>

        <form action={signIn} className="mt-5 flex flex-col gap-4">
          {next && <input type="hidden" name="next" value={next} />}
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
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center justify-between">
              <label htmlFor="password" className="stencil text-faint">
                Password
              </label>
              <Link
                href={
                  next
                    ? `/forgot-password?next=${encodeURIComponent(next)}`
                    : "/forgot-password"
                }
                className="text-aside text-faint underline underline-offset-2 hover:text-pine"
              >
                Forgot?
              </Link>
            </span>
            <PasswordInput
              id="password"
              name="password"
              required
              autoComplete="current-password"
              className="border border-rule-strong bg-surface px-3.5 py-2.5 text-[15px] text-ink focus:border-pine focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="mt-2 rounded-full bg-pine px-4 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
          >
            Log in
          </button>
        </form>

        <PageFooter trust tone="marketing" />
      </div>
    </main>
  );
}
