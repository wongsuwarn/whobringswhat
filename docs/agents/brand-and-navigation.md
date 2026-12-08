# Brand mark and navigation

> **Covers:** the "Everything fits" mark and where it appears, the navigation grammar (header home, breadcrumbs, trip nav, mobile home), `/how-it-works`, My gear, and the shared marketing building blocks.
> **Read when:** before changing the logo, `AppHeader`, `TripNav`, navigation destinations or `/how-it-works`.

The mark is **"Everything fits"** — three bags in three tones, packed so
exactly they make one rounded square. It's departure-morning boot-Tetris,
won: the three tones are three households, and the perfect fit is the
product's promise. Chosen (over tag, tent, camp, bunting and stack
directions — see the mark-options artifact from July 2026) because it
carries "a whole made of parts" while staying crisp at 16 px: three rounded
rects, no fine detail to muddy. The same geometry lives across these surfaces,
which must stay in sync: `public/icon.svg` (knocked out of a slate square; favicon
+ manifest), `src/components/Logo.tsx` (currentColor with opacity steps for
light surfaces; `LogoMark` and `LogoLockup`), `src/app/apple-icon.tsx`
(build-time PNG — apple-touch-icon can't be SVG), and all four
`opengraph-image.tsx` routes.

Usage rule: the **full lockup** (slate mark + Newsreader wordmark) appears
only where the product introduces itself — landing, login, signup, trust/legal,
Join, email and share images. **Inside the authenticated product, `AppHeader`
shows the compact slate mark alone at every width.** This is the exact
Weather Slate + Ruled Plan identity boundary approved 2026-08-06: working
chrome stays in Hanken and the Newsreader wordmark never leaks into it.
`LogoWordmark` (`src/components/Logo.tsx`) is the one treatment — Newsreader
semibold, `text-ink`, no wrap, at `WORDMARK_RATIO = 0.8` against the mark,
matching the approved 20px wordmark / 25px mark specimen. Keep the mark's 18px
in-product size and matched `p-1.5`/`-m-1.5` hit-area idiom; do not grow the
header row. Hanken and Plex preload globally through `FontPreloads`; Newsreader
loads on demand at its narrow display boundary.

**That header is the mark's one in-app home, and the mark is the home
button.** This reverses the earlier rule that trip pages and lists carry no
mark at all. It changed because a first-time user repeatedly asked "where is
the homepage, and how do I get back?" — Gear and Account lived only on the
dashboard and vanished inside a trip, and the way back was a breadcrumb
wearing six different labels with two different destinations. Logo-as-home is
the convention people actually reach for, and the cost of the old rule was
users who couldn't navigate.

The rule that survives is the one that mattered: **don't scatter the mark
beyond that header.** Individual trip, list, meal and people screens still
carry no mark of their own.

Navigation now has one grammar, and new screens should follow it: **the header
is home; a breadcrumb is up-one-level, and only exists when there is a level
in between.** So a list says "← {trip name}" and a trip says nothing at all —
its "up" is home, which the mark already covers. Two controls doing one job is
what sent people hunting in the first place.

**The trip nav has three stable primary destinations: Group list, My stuff
and People.** Food and Asks live under the native, no-JS `More` disclosure
until they earn promotion: Food once a meal exists; Asks once there is an open
ask or actionable/unread state (`tripNavPromotions`, `src/lib/navigation.ts`).
Routes never depend on promotion — direct links and the empty Food/Asks screens
keep working. Keep the stable three first when a feature promotes so adding
content doesn't move familiar destinations. Account-owned destinations never
belong in this trip-scoped menu.

**Mobile also gets a second way home, in the bottom tab bar (`TripNav.tsx`).**
This is an addition to logo-as-home, not a reversal of it: a mobile thumb
looks in the bottom trip navigation first. The `sm:hidden` Home control stays
a different kind of action — a filled slate circle plus hairline divider —
because it leaves the trip, while the outline tabs and More switch within it.

**The signed-in header carries a home icon of its own, before the
destinations** (`HeaderHomeLink`, `src/components/AppHeaderNav.tsx`; decided
2026-08-05). The mark still links home and always did — but it
reads as identity first, and someone looking for the way back reaches for a
home glyph. So the mark is no longer the *only* header home path, and the
icon is unconditional at every width: before "How it works" on desktop,
before "Account" below `sm` where that's hidden, one order everywhere. It
never takes the destinations' active/slate state — going slate on `/` would
announce "you are here" in the one place nobody needs telling.
**Its `-translate-y-[1.75px]` is load-bearing, not a fudge**: the criterion is
that the icon's ink bottoms out **~2px below** the stencil text's — flush
(the original `-translate-y-[3.75px]`) shipped and read slightly too high
(decided 2026-08-05) — and three boxes disagree about where "the
bottom" is, a nav link's rect being its *line box* (~5px below where 11px
uppercase mono stops, since caps have no descenders) while `HomeIcon`'s
strokes stop at y=21 of a 24 viewBox. Aligning to any of those pushes it the
wrong way by much more than the deliberate 2px. Re-measure rather than reason
if the stencil face or its line-height changes, keeping the intended gap
rather than the literal number; evidence and method in
`.pr-assets/wpt-home-icon-header/README.md` (the flush original) and
`.pr-assets/wpt-home-icon-nudge-down/README.md` (the nudge). Signed-out
visitors get a different header (`LogoLockup` + Log in / Sign up) and are
untouched — returning home is an in-app need.

Sign out is **not** in the header. It's a once-in-a-while action that was
taking permanent space on the dashboard; it lives on `/account`, which is
where someone goes looking for it.

**"How it works" (`/how-it-works`, `src/app/how-it-works/page.tsx`) is the
one place signed-in wayfinding meets the marketing pitch.** An invite link
takes a new user straight into an account without ever passing `/`'s
landing page, and `/` only renders that page while signed out — so once
signed in there was no way back to it. Desktop keeps it in `AppHeader` beside
Account; mobile keeps only Account in persistent global chrome and exposes
How it works from Account's `More` section instead. It has no auth gate, so a
signed-out visitor can still land on it directly (search, a shared link). It
keeps the problem→solution arc the copy was written in — "Sound familiar?"
before the walkthrough — and opens with its own page-level `<h1>` +
one-sentence intro (no hero here, so it needs one).

**Reusable gear is account-owned navigation.** The existing `/gear` URL stays
stable, but its destination label and page heading are **My gear**. It is
reached from Account's `More` section at every width, never from `AppHeader`
or a trip's `More` menu; `APP_HEADER_DESTINATIONS` and
`ACCOUNT_NAVIGATION_DESTINATIONS` in `src/lib/navigation.ts` are the shared
navigation contract. This naming rule applies to that account destination,
not to ordinary packing copy where “gear” remains the domain noun.

**`/` and `/how-it-works` are one marketing world, not two**, and a change
to the shared building blocks moves both by design (decision recorded in
`docs/landing-redesign/concepts.md` §Decision 2). Both render
`src/components/landing-mocks.tsx` — `Entry`, `KitRow`, `Screen`, `Meter`,
`Step`, `Panel`, `Marginal`, the chips — never a re-inlined copy. What
stays different is only what should: no hero and no signup pitch on
`/how-it-works`, `AppHeader` on top when signed in (with `width="wide"`,
which exists solely so the header's inner container matches the marketing
`max-w-6xl` instead of sitting ~240px inset from the content beneath it),
and a close that offers the samples rather than a signup button. It also
keeps two things Landing doesn't carry in full, so the two pages earn
separate existences: the single-day event framing and the saved-gear panel.

**Entry 01 ("It's nine o'clock the night before") renders as the same
full-bleed dark band `Landing.tsx` uses for the identical content** (decided
2026-08-01): most real users arrive via an invite link and create
an account immediately, so this page — not `/` — is most people's only
exposure to the product's visual identity, and there's no drawback to the
two looking more alike. `docs/landing-redesign/implementation-report.md`'s
"the dark band appears once" is a within-page pacing rule (don't make every
section on *one* page look different) — read against its neighbouring
bullets in that list, not a claim that only one page in the product may ever
use it; reusing the identical block, in the identical treatment, across the
two pages this project already treats as one marketing system (Decision 2
above) is the documented rule, not an exception to it. The band's own
`<h2>`/eyebrow are hand-rolled rather than wrapped in `Entry` — the numbered
spine's ink/faint tokens and `<Rule>`'s hairline read as invisible or
wrong-contrast on a dark ground, same reason `Landing.tsx`'s band skips
`Entry` too. Its "01 — Sound familiar?" eyebrow was already documented two
paragraphs up as this page's own arc; the code just hadn't caught up.
Entries 04 and 05 also each gained one row (a packed "Cool-bag", a gap
"Mallet") that their own existing lead copy already promised but the mock
didn't show — read `chat-lands`/`band-settles`/`fills-in`/`seg-fills` in
globals.css before adding a third: they're shared with `Landing.tsx` and
already scoped inside `@media (prefers-reduced-motion: no-preference)` with
no fallback state outside it, so reusing them (rather than inventing new
motion) is what keeps reduced-motion and no-JS both resolving to the
finished page for free.

Front-door pages that ask something of a first-time visitor — login,
signup, and the join card — also carry the same "Questions?
hello@wepacktogether.com" contact line as landing and /trust, so a person
hesitating anywhere in that flow has the same way to reach a human.
