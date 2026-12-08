import Link from "next/link";
import { LogoLockup } from "@/components/Logo";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";

export const metadata = {
  title: "Privacy notice — Who Brings What",
};

/**
 * The formal counterpart to /trust. Same house rule: every statement must be
 * checkably true in this codebase — but this page is structured the way a
 * privacy notice is expected to be (what we hold, why, who processes it,
 * your rights), because a packing app holds more than it looks like it does:
 * travel dates say when a home is empty, and dependents are children's names.
 *
 * /trust stays the human version; this is the reference version. If either
 * stops being true — analytics added, a new third party, email used beyond
 * auth — both pages change in the same commit.
 *
 * Kit List visual system, same world as `/` and `/trust`. Restyled only;
 * every statement below is the same text as before, unchanged in meaning.
 */
export default function PrivacyPage() {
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
            Privacy notice
          </h1>
          <p className="mt-3 max-w-[52ch] text-lead text-faint">
            The plain-words version of this lives at{" "}
            <Link
              href="/trust"
              className="text-pine underline underline-offset-2"
            >
              How we treat your stuff
            </Link>
            . This page says the same things in the shape a privacy notice is
            expected to take.
          </p>
        </header>

        <div className="mt-10 flex flex-col gap-7">
          <Section title="Who is responsible for your data">
            We Pack Together is the service at whobringswhat.app. For
            anything about your data — questions, requests, complaints —
            email{" "}
            <a
              href="mailto:hello@wepacktogether.com"
              className="text-pine underline underline-offset-2"
            >
              hello@wepacktogether.com
            </a>{" "}
            and a human will answer.
          </Section>

          <Section title="What we hold">
            Three kinds of things. Your account: the email address and name
            you sign up with (or that Google passes us if you sign in with
            Google — those same two things, nothing else). What you type in:
            trips and events, dates, locations, lists, items, who&apos;s
            bringing what, meals, dietary notes, messages you post to the
            others on a trip, and the names of the people on them. And, if
            you invite someone by name and add their email, that address —
            used once to send them a join link, visible only to you until
            they join, and discarded the moment they do. People on a trip or
            event can be just a first name with no account — including
            children, whose names are entered by the adult organising it. We
            never ask children for anything, and accounts are for adults
            organising their own packing.
          </Section>

          <Section title="Why we hold it, in legal terms">
            We hold your account details and trip or event content because
            that&apos;s the service — keeping shared packing lists for you
            and your group (in GDPR terms, performance of a contract). We
            hold operational records like sign-in sessions to keep accounts
            secure (legitimate interest). There is no basis to look for
            beyond those, because we don&apos;t do anything else with it: no
            profiling, no advertising, no sale of data, ever.
          </Section>

          <Section title="Packing lists you choose to publish">
            If you publish a list as a template and then take the further
            step of publishing it to the web, its item names, categories,
            quantities, and a few frozen facts about its shape become
            publicly readable and indexed by search engines, without a We
            Pack Together account. This only happens when you take that
            specific action — never automatically, and never for a list
            shared only with other signed-in users of the app.
          </Section>

          <Section title="Who else touches it">
            Supabase hosts our database and handles sign-in — everything you
            type lives in a Postgres database they host, and nowhere else.
            Google is involved only if you choose &ldquo;sign in with
            Google&rdquo;, and only to tell us your name and email; we tell
            it nothing back. Resend sends the invite email when you add
            someone by email — it receives that person&apos;s address and
            the trip or event&apos;s name, nothing else about the trip, and
            only when you take that action. If you&apos;ve added a postcode
            to a trip or event, we send it to two free services —
            postcodes.io and Open-Meteo — to show a forecast; they receive
            the postcode alone, nothing else about the trip. The little map
            of the destination comes from OpenStreetMap, and our server
            fetches it, not your browser: OpenStreetMap sees a request from
            us for one place on the map, and never sees you — not your
            address, not which trip it was for, not that you visited at all.
            There are no analytics providers, no advertising networks, and no
            tracking scripts on any page.
          </Section>

          <Section title="Cookies">
            Only the ones that keep you signed in. No advertising cookies, no
            analytics cookies, no third-party cookies — which is why
            there&apos;s no cookie banner to click through.
          </Section>

          <Section title="Who can see what">
            A trip or event is visible only to its members — enforced in the
            database, not just the interface. An invite link shows its name,
            dates and members&apos; first names to whoever holds it, so a
            friend can look before joining; treat it like a spare key, and
            reset it from the People page if it gets somewhere it
            shouldn&apos;t. Your email is never shown to anyone on your trip
            or event. Within a trip, members can see each other&apos;s lists
            — that&apos;s the point of planning together — except for a list
            you scope to &ldquo;just me&rdquo;, which nobody else can see, or
            see the existence of, and which is left out of the invite
            preview, the shareable &ldquo;still needed&rdquo; summary and
            other people&apos;s export of the trip. The one further
            exception: if you mark an item on your{" "}
            <Link
              href="/gear"
              className="text-pine underline underline-offset-2"
            >
              gear list
            </Link>{" "}
            as shared, its name, category and photo become visible to people
            you&apos;ve been on a trip with — including a past trip, not only
            your current one — until you turn sharing off for that item. Off
            by default, chosen per item, and never anything beyond the item
            itself.
          </Section>

          <Section title="How long we keep it">
            While you use it. Deleting an item, a trip or event, or your
            whole account removes the data from the live database
            immediately — not archived, not soft-deleted. Our hosting
            provider keeps short-lived database backups for disaster
            recovery, which expire on their own schedule.
          </Section>

          <Section title="Your rights">
            Under UK and EU data-protection law you can ask for a copy of
            your data, have it corrected, have it deleted, take it
            elsewhere, or object to how it&apos;s used. Most of that is built
            in: every trip and event has an Export link, and the account page
            has a real &ldquo;delete my account&rdquo;. For anything else,
            email us. If you think we&apos;ve handled your data badly, you
            can complain to your data-protection authority — in the UK, the
            ICO.
          </Section>

          <Section title="When this page changes">
            If we ever add a third party, use email beyond signing in, or
            change anything else this page promises, this page and{" "}
            <Link
              href="/trust"
              className="text-pine underline underline-offset-2"
            >
              /trust
            </Link>{" "}
            change in the same release — the promises and the code travel
            together.
          </Section>
        </div>

        <p className="mt-9 text-aside leading-relaxed text-faint">
          This notice is written in plain words on purpose and hasn&apos;t
          yet been through a legal review. If anything in it understates
          your legal rights, your rights win.
        </p>

        <footer className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-aside">
          <Link
            href="/trust"
            className="font-medium text-pine underline underline-offset-2"
          >
            How we treat your stuff
          </Link>
          <Link
            href="/terms"
            className="font-medium text-pine underline underline-offset-2"
          >
            Terms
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
