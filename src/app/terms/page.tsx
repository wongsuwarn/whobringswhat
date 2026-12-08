import Link from "next/link";
import { LogoLockup } from "@/components/Logo";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";

export const metadata = {
  title: "Terms — Who Brings What",
};

/**
 * Short on purpose. The service is free and the data promises live on
 * /privacy and /trust; what's left for terms is ownership, fair use, and
 * honest limits of a free service — said plainly, in the house voice.
 *
 * Kit List visual system, same world as `/` and `/trust`. Restyled only;
 * every statement below is the same text as before, unchanged in meaning.
 */
export default function TermsPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="kit-page grow bg-paper px-6 py-16 sm:px-8 sm:py-20"
    >
      <ViewTransitionOptIn />
      <div className="mx-auto w-full max-w-2xl">
        <header>
          <span className="vt-brand inline-flex">
            <LogoLockup size={22} />
          </span>
          <h1 className="mt-4 font-display text-statement font-semibold text-ink">
            Terms
          </h1>
          <p className="mt-3 max-w-[52ch] text-lead text-faint">
            The short version: it&apos;s free, your stuff stays yours, be
            decent with the shared parts, and we&apos;ll be straight with you
            about the rest.
          </p>
        </header>

        <div className="mt-10 flex flex-col gap-7">
          <Section title="What this is">
            We Pack Together keeps shared packing lists for trips and events.
            Using it means agreeing to these terms; if you don&apos;t agree,
            don&apos;t use it — no hard feelings.
          </Section>

          <Section title="Your content is yours">
            The trips, lists and names you enter belong to you and your
            group. You give us exactly one permission: to store that content
            and show it to the people on the trip it belongs to —
            that&apos;s what the product is. We claim nothing else, and how
            we look after it is on the{" "}
            <Link
              href="/privacy"
              className="text-pine underline underline-offset-2"
            >
              privacy notice
            </Link>
            .
          </Section>

          <Section title="Shared trips are shared">
            People on a trip can add, edit, tick off and delete the things
            the trip needs — that&apos;s cooperation, not a flaw. Only enter
            people into a trip who&apos;d be happy to be on it, and only
            share an invite link with the people actually coming.
          </Section>

          <Section title="Fair use">
            Don&apos;t use it to harass anyone, store unlawful content,
            probe or overload the service, or pile in data that has nothing
            to do with packing for a trip. We can close accounts that do —
            with notice where that&apos;s reasonable, without where it
            isn&apos;t.
          </Section>

          <Section title="Honest limits">
            It&apos;s a free service, provided as-is. We work to keep it up
            and your data safe, but we can&apos;t promise it will never be
            down, wrong or lost — keep an export of anything you can&apos;t
            afford to lose (every trip has an Export link). To the extent
            the law allows, our liability to you is limited to re-providing
            the service; nothing in these terms limits liability the law
            says can&apos;t be limited.
          </Section>

          <Section title="Leaving">
            Stop using it whenever you like — the account page has a real
            delete, and export is always there first. We&apos;d only ever
            close the service itself with notice on the site and time to
            take your data with you.
          </Section>

          <Section title="Changes">
            If these terms change in a way that matters, the change appears
            here and the date below moves. Carrying on using the service
            after that means the new terms.
          </Section>
        </div>

        <p className="mt-9 text-aside leading-relaxed text-faint">
          Written in plain words on purpose; not yet through a legal review.
          If anything here understates your statutory rights, your rights
          win. Last changed: July 2026.
        </p>

        <footer className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-aside">
          <Link
            href="/privacy"
            className="font-medium text-pine underline underline-offset-2"
          >
            Privacy notice
          </Link>
          <Link
            href="/trust"
            className="font-medium text-pine underline underline-offset-2"
          >
            How we treat your stuff
          </Link>
          <a
            href="mailto:hello@wepacktogether.com"
            className="font-medium text-pine underline underline-offset-2"
          >
            hello@wepacktogether.com
          </a>
        </footer>
      </div>
    </main>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-t border-hairline-strong pt-6 first:border-t-0 first:pt-0">
      <h2 className="font-display text-entry font-semibold text-ink">
        {title}
      </h2>
      <p className="mt-2 text-read text-faint">{children}</p>
    </section>
  );
}
