# Who Brings What — design note

**The idea: a menu card that fills itself in.** A shared meal already has an
object everyone recognises, the menu. So the front door, the dinner page and
the guest's invite all read like one: courses as headings in a serif, dishes
as lines with dotted leaders to whoever is bringing them, and "nobody yet"
where a gap is. The mark, "Every course covered", is one plate cut into four
wedges. It's four contributions making one meal, and it stays a crisp circle
at 16px and 18px (`src/lib/brand-mark.ts` is the single geometry source).

**Where the new look applies.** The base `@theme` in `globals.css` keeps
exactly the 155978f values (slate, warm paper, graph grid), so camping trips
and every other non-dinner screen look as they did. The Damson & Linen
palette is a scope: `body:has(.dinner)` overrides the same tokens, and the
`.dinner` marker sits on:

- dinner trips (`trips/[tripId]/layout.tsx` wraps the trip in a
  `display: contents` div when the trip is a dinner);
- the landing, how-it-works, login, signup, forgot and reset password;
- both join doors (`JoinShell`) and the guest page (`/guest/[secret]`);
- the new-dinner form.

`/trust`, `/privacy`, `/terms`, the dashboard, Gear and Account carry no
marker and keep the base look. The header is the same everywhere: the mark is
drawn in its own `brand` token (damson, never rescoped) with "Who Brings
What" written beside it at every width.

**Palette inside the dinner scope**

| Role | Token | Hex | Contrast |
| --- | --- | --- | --- |
| Ground (linen) | canvas | #F6F0E6 | — |
| Ink | ink | #2B2226 | 13.63 on linen, 15.45 on white |
| Secondary text | muted / faint | #5C5256 / #665C60 | 6.62 / 5.67 on linen |
| Identity, action (damson) | pine | #6E2F50 | 8.48 on linen; white on damson 9.61 |
| Selected choice | pine-soft | #F3E6EC | damson text on it 7.93 |
| Covered | ok | #2B7647 | 5.55 on white, 4.89 on linen |
| Short / gap | amber / amber-deep | #8A5B20 / #744914 | 5.15 on linen; deep on amber-soft 6.62 |
| Field outline (new) | field | #8C7F72 | 3.89 on white, 3.43 on linen (non-text 3:1) |
| Mark (everywhere) | brand | #6E2F50 | 8.4 on the base paper, 8.48 on linen |

Hairlines (#E2D8CA, #BFB2A3) are decorative rules only. On the dinner and
guest forms, text fields use `field` so their edge meets 3:1. Outside the
scope, `field` is #848D91 (3.4:1 on white).

**Type.** Three self-hosted families under `public/fonts/`, each with its
SIL Open Font Licence file:

- **Newsreader**: course headings, dinner names and the hero.
- **Hanken Grotesk**: all working text.
- **IBM Plex Mono**: small state labels.

No new families, no third-party font requests.

**Suggestions, sample dinner only** (`src/lib/dinner-ideas.ts`,
unit-tested). These are fixed example text and only appear when
`trip.is_demo` is true. A real dinner shows no idea row, no "Bring this" and
no host nudge, and its dish input falls back to a plain placeholder. On the
sample, one idea is picked by plain rules from the balance the page already
computes:

- **A missing vegan or vegetarian option comes first.** The match
  (`MEAT_FREE_GAP`) accepts the singular and plural strings `dinner.ts`
  writes, such as "Nothing yet for the two vegans.". That idea is the only
  one with a dietary note ("vegan").
- **Otherwise the least-covered course**, noted only with how many it
  serves.

On the sample it shows as:

- a quietly marked "Idea" row with a "Bring this" link that prefills the add
  form (a plain link, so it works with JS off);
- the dish input's placeholder;
- for the host only, a nudge to Asks when a course is over 150% covered.

There's no API call, no server action and no data change.

**What changed in the app** (visuals and words only):

- **The menu page** leads with the reply, then the table card (course bars,
  essentials, warnings, and the idea on the sample), then the menu grouped by
  course, then "What are you bringing?".
- **Nav** reads The menu / My dishes / Guests on a dinner.
- **Mine, People and Asks** talk about dishes and guests on a dinner.
- **Dinners get their own vocabulary**: "starts in", "the dinner". The
  database `kind` stays `trip`.
- **The signed-out guest at `/join/[token]`** answers first ("Are you
  coming? — No account needed", 44px choices, a 48px "Save my answer"), sees
  what's still needed, and is offered sign-in only to take a dish.
- **"Start a dinner"** on the landing now lands on the dinner form after
  signup.
- **/how-it-works** keeps "Everyone's bringing something. Nobody's quite sure
  what." as its h1. "How a dinner comes together" is a section heading above
  the steps.
- **The quick-add row flash** (`item-row-flash`) and the marketing focus
  rings are kept, with the reduced-motion rule.

**Left alone:**

- the database, migrations, RPCs and every server action's behaviour;
- email templates and senders, `/trust`, `/privacy`, `/terms`, domains and
  canonical URLs, including the `hello@wepacktogether.com` contact line, the
  calendar `PRODID` and the map tile `User-Agent`;
- camping and trip flows, in both look and words;
- `landing-mocks.tsx`, which is still used by the join shell and its test.

The landing and how-it-works pages have no client components, render
finished with JS off, and have no motion beyond CSS that reduced-motion
removes. The old front-door reveal and scroll proof are deleted.

**Visual baselines.** The two add-item baselines are back to the 155978f
files and pass unchanged. The three item-row baselines were regenerated.
The colours are the same, but the old reveal's subset `@font-face` for
IBM Plex Mono 500 had been shadowing the app's own Plex 500. With the reveal
gone, the stencil captions render from the full Plex file, which shifts
antialiasing by a subpixel. Putting that face back makes all six pass
against the 155978f baselines, which confirms that's the only cause.

**Gate output** (branch `wpt-design-b`):

```
npx tsc --noEmit        exit 0, no errors
npx eslint .            exit 0, no problems
npm test                Test Files 27 passed (27) · Tests 287 passed (287)
npx next build          exit 0 · Compiled successfully
npx playwright test     6 passed (in mcr.microsoft.com/playwright:v1.62.1-noble)
```

Checked at 1440 and 390 against a local stack:

- the sample camping trip's main, People and list pages, which compute the
  base canvas #F3F0E8, slate #4F7085 and the graph grid;
- the sample dinner, which computes linen #F6F0E6 and damson #6E2F50, with
  the idea shown;
- the same dinner with `is_demo` off, which shows no idea, no "Bring this"
  and a plain placeholder;
- the header, which shows the wordmark on every one of them.
