import { LogoLockup } from "@/components/Logo";
import { Rule } from "@/components/landing-mocks";
import { PageFooter } from "@/components/PageFooter";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";

/**
 * The frame around every join screen, whichever door someone came through —
 * a pasted link or a code read out over the phone. Most people land here
 * never having heard of the product, so it says who's hosting before it asks
 * anything.
 *
 * Kit List visual system: paper ground, the mark straight on it (no boxed
 * tag surface), and a hairline rule doing the job a rounded card used to —
 * "radius is reserved for a device screen, an avatar and a pill button"
 * (AGENTS.md), and this frame is none of those.
 */
export function JoinShell({ children }: { children: React.ReactNode }) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="kit-page dinner grow bg-paper px-6 py-16"
    >
      <ViewTransitionOptIn />
      <div className="mx-auto w-full max-w-md">
        <header className="mb-6 flex justify-center">
          <span className="vt-brand inline-flex">
            <LogoLockup size={22} />
          </span>
        </header>
        <Rule strong />
        <div className="pt-7">{children}</div>
        <PageFooter className="mt-8 text-center" tone="marketing" />
      </div>
    </main>
  );
}
