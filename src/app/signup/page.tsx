import Link from "next/link";
import { LogoLockup } from "@/components/Logo";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";
import { PageFooter } from "@/components/PageFooter";
import { GoogleSignInButton, OrDivider } from "@/components/GoogleSignInButton";
import { PasswordInput } from "@/components/PasswordInput";
import { signUp } from "../login/actions";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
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
            Create an account
          </h1>
          <p className="mt-2 text-read text-faint">
            Already have one?{" "}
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

        <div className="mt-8">
          <GoogleSignInButton next={next} />
        </div>

        <div className="mt-5">
          <OrDivider />
        </div>

        <form action={signUp} className="mt-5 flex flex-col gap-4">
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
            {/* Said at the exact moment the doubt occurs, not on a policy page
                three links away. */}
            <span className="text-aside leading-snug text-faint">
              Just for signing in — no marketing, and the people you plan with
              see your name, never your email.
            </span>
          </label>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="password" className="stencil text-faint">
              Password
            </label>
            <PasswordInput
              id="password"
              name="password"
              required
              minLength={6}
              autoComplete="new-password"
              className="border border-rule-strong bg-surface px-3.5 py-2.5 text-[15px] text-ink focus:border-pine focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="mt-2 rounded-full bg-pine px-4 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
          >
            Create account
          </button>
        </form>

        <p className="mt-8 text-aside text-faint">
          Wondering what happens to what you type in?{" "}
          <Link
            href="/trust"
            className="text-faint underline underline-offset-2 hover:text-pine"
          >
            How we treat your stuff
          </Link>
        </p>
        <PageFooter className="mt-2" tone="marketing" />
      </div>
    </main>
  );
}
