import Link from "next/link";
import { LogoLockup } from "@/components/Logo";
import { ViewTransitionOptIn } from "@/components/ViewTransitionOptIn";

export const metadata = {
  title: "How we treat your stuff — Who Brings What",
};

/**
 * The trust page. Deliberately public — the session proxy refreshes a
 * cookie and does not gate this route — and deliberately plain: this is the
 * product keeping its own voice while saying the quiet things out loud.
 *
 * House rule for this file: every promise on it must be checkably true in
 * this codebase. Nothing aspirational dressed as fact. A dinner is a trip
 * with `is_dinner`; camping trips and events are still in the app, and the
 * promises that are only about that packing life sit in the last section.
 *
 * Kit List visual system (paper ground, one grotesque, hairline rules) — same
 * world as `/` and `/how-it-works`.
 */
export default function TrustPage() {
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
            How we treat your stuff
          </h1>
          <p className="mt-3 max-w-[52ch] text-lead text-faint">
            A dinner says where you&apos;ll be, who&apos;s coming, and — if
            someone writes it — what they can&apos;t eat. So here are the
            rules of the place, in plain words.
          </p>
        </header>

        <div className="mt-10 flex flex-col gap-7">
          <Promise title="A dinner is visible only to the people on it.">
            So is a trip, and so is an event. Every read and write is checked
            against membership in the database itself, not just in the
            interface. An invite link is the way in before someone has an
            account. Holding it reveals the name, when it is, the place when
            one is set, the names people gave — or a child&apos;s initial,
            when a parent has asked for that name to be hidden — and the
            shared list: each dish or item, and how much of it is covered. It
            does not include email addresses or what anyone can&apos;t eat. A
            reply sent with no account is left off those names, and a list
            kept to one person is left off entirely. Whether something is
            packed is hidden on that link; it reads as claimed. A short code,
            before anyone signs in, shows the name and the dates, not the
            people or the list. Treat an invite link like a spare key — share
            it with the people coming, not the group chat of a thousand.
          </Promise>

          <Promise title="Your email is for signing in. That's all.">
            No marketing, no newsletters, no &ldquo;we miss you&rdquo;. The
            other people on a dinner, a trip or an event never see your
            address — they see the name you give. Sign in with Google if
            you&apos;d rather skip a password: we only ever ask it for the
            basic sign-in details Google shares (name, email and profile
            picture), and we don&apos;t send it the plan. Typing someone
            else&apos;s email to invite them sends one join link. Only you can
            see the address you entered. Everyone else sees that an invite
            went out. The service that sends it, Resend, receives that
            address, the name you typed for them, and the gathering&apos;s
            name, so it can deliver the link. When that person claims the
            name and joins, the address is cleared. There is no expiry: an
            invite nobody uses keeps the address on that dinner, trip or
            event.
          </Promise>

          <Promise title="Share as little as you like.">
            A dinner needs an idea and a place. The date can wait, and a cap
            on how many can come is optional. A guest can reply under a name,
            with no account. An account is for promising a dish yourself.
          </Promise>

          <Promise title="What you can't eat stays with the dinner.">
            You can write it in your own words, including with no account. On
            the reply form that is one need per line. Anyone on the dinner
            who has an account sees those words beside your name, so whoever
            is cooking can plan around them. A guest with no account sees
            their own, not everyone else&apos;s. The invite link does not
            carry them, and the invite email does not either. You can change
            them or take them off. The host can take them off too. If you
            have an account and choose &ldquo;Keep for next time&rdquo;, a
            copy stays on your account after the dinner is deleted. On a
            dinner you are still on, &ldquo;Don&apos;t keep these&rdquo; clears
            that copy — it shows only once keeping is already on, and only
            while you have needs written there. Deleting your account removes
            it.
          </Promise>

          <Promise title="No ads, no tracking, no analytics.">
            There are no advertising or analytics scripts on any page.
            Nothing watches how you move through the site, and nothing
            follows you afterwards. What we hold is what people put in — the
            dinner, the lists, the replies — and the name and email an
            account needs to sign in.
          </Promise>

          <Promise title="Deleting really deletes.">
            Remove a dish or an item and it&apos;s gone. Delete a dinner, a
            trip or an event and its lists, who promised what, and the notes
            go with it, immediately — not hidden, not archived. A trip or
            event&apos;s meal rota goes too. We ask you to confirm before the
            whole gathering is deleted. A copy of dietary needs you chose to
            keep, and gear you saved for yourself, stay on your account.
          </Promise>

          <Promise title="Your data lives in one database.">
            What we keep is stored in Postgres, hosted by Supabase. We
            don&apos;t sell it. Google is involved only if you sign in with
            it, and Resend only if you send an invite — both described above.
            A postcode is not part of starting a dinner. If one is added
            later, a forecast and a small map use three further services, set
            out under packing lists below.
          </Promise>

          <Promise title="Leave whenever, and take your stuff with you.">
            Every dinner, trip and event has an{" "}
            <span className="font-semibold text-ink">Export</span> link on
            its details page. The file holds the gathering, the people, the
            lists and who promised what, the notes, dietary needs, messages
            and asks. It leaves out who is cooking which course. On a shared
            list, whether someone else has packed an item is hidden in that
            file the same way it is on the page. Your{" "}
            <Link
              href="/account"
              className="text-pine underline underline-offset-2"
            >
              account page
            </Link>{" "}
            has a real &ldquo;delete my account&rdquo;, not a support ticket.
            If you own a dinner, trip or event that another person has
            joined with an account, deletion is refused until you delete that
            gathering, or until yours is the only account on it. A guest who
            replied with no account does not block this. There is no way to
            hand the gathering over to someone else.
          </Promise>

          <section className="border-t border-hairline-strong pt-6">
            <h2 className="font-display text-entry font-semibold text-ink">
              If you use packing lists
            </h2>
            <p className="mt-2 text-read text-faint">
              Camping trips and one-day events are still here, on the same
              membership rules as a dinner. A list you keep to yourself, and
              publishing a list, work on a dinner&apos;s list too. Gear you
              share counts a dinner as a gathering you&apos;ve been on
              together. The forecast and the map run only when a postcode is
              set.
            </p>
          </section>

          <Promise title="A list marked “Just me” is only ever yours.">
            Everything else on a trip is visible to everyone on it, on purpose
            — that&apos;s how a group spots what nobody&apos;s bringing. A
            list you scope to just you is the exception: the others
            don&apos;t see its name, its contents, or that it exists at all,
            and it&apos;s left out of the invite preview, the &ldquo;still
            needed&rdquo; message you can copy into a group chat, and their
            export of the trip. That&apos;s checked in the database, not just
            hidden in the interface.
          </Promise>

          <Promise title="Sharing your gear with your crew is your choice, off by default.">
            Your{" "}
            <Link
              href="/gear"
              className="text-pine underline underline-offset-2"
            >
              gear list
            </Link>{" "}
            is private unless you mark a specific item as shared. A shared
            item becomes visible to people you&apos;ve actually shared a
            dinner, a trip or an event with — including gatherings other than
            the one you&apos;re on now, so a new one can start from what your
            crew already owns — never to anyone else. Only the item itself: its
            name, category and photo, never which gathering it was on, your
            email, or anything else about you. Turn it off for an item and it
            stops being visible immediately.
          </Promise>

          <Promise title="On a trip or an event, the date and the place can stay vague.">
            The date can be as vague as &ldquo;2027&rdquo;, the location as
            vague as &ldquo;somewhere in the Peaks&rdquo;, and people can be
            on it under a name. An account is only needed when someone wants
            to tick things off themselves.
          </Promise>

          <Promise title="Publishing a list to the web is your choice, and it's not your dinner, trip or event.">
            Saving a list as a template never shares the dinner, trip or event —
            sharing it with other people on the app is a separate step, and
            putting it on the open web (searchable on Google, no account
            needed to view) is a further, separate step you take
            deliberately. What goes out is the list itself — item names,
            categories, quantities, notes, and a few frozen facts about its
            shape (nights, people, season) — never who was on it, or who
            brought what.
          </Promise>

          <Promise title="A postcode feeds a forecast and a map.">
            Adding one is optional. A new dinner does not ask for it. If a
            dinner, trip or event has one, postcodes.io turns it into
            coordinates and Open-Meteo returns a forecast for the header.
            postcodes.io sees the postcode. Open-Meteo sees those
            coordinates. Neither receives the name, the dates, or who&apos;s
            coming. OpenStreetMap draws the small map:
            our server fetches that picture and passes it on, so
            OpenStreetMap sees us asking about a place, never you looking at
            it. Directions is a separate link that opens Google Maps with the
            postcode; that click leaves this site. A short invite code&apos;s
            lookup can return a stored postcode. The page drops it, and does
            not print it.
          </Promise>
        </div>

        <p className="mt-9 text-aside leading-relaxed text-faint">
          Prefer it in formal shape? The{" "}
          <Link
            href="/privacy"
            className="text-faint underline underline-offset-2 hover:text-pine"
          >
            privacy notice
          </Link>{" "}
          and the{" "}
          <Link
            href="/terms"
            className="text-faint underline underline-offset-2 hover:text-pine"
          >
            terms
          </Link>{" "}
          are the formal pages.
        </p>

        <footer className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-aside">
          <Link
            href="/login"
            className="font-medium text-pine underline underline-offset-2"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="font-medium text-pine underline underline-offset-2"
          >
            Create an account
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

function Promise({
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
