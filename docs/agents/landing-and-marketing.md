# Landing page, marketing copy and OG images

> **Covers:** the landing page ("The Kit List"), OG cards and meta description, marketing copy rules, specimens and mobile composition, and the brand voice.
> **Read when:** before changing `Landing.tsx`, `landing-mocks.tsx`, `LandingProductProof`, any `opengraph-image.tsx`, `SITE_DESCRIPTION` or any user-facing copy.

The landing page (`src/components/Landing.tsx`, rendered by `/` when signed
out) and the OG cards (`src/app/opengraph-image.tsx`, site default, and
`src/app/join/[token]/opengraph-image.tsx`, the per-trip invite unfurl —
that one matters most, since join links are pasted into chat apps and the
unfurl is most new users' first sight of the brand) follow the same honesty
rule as /trust: no testimonials, no invented numbers, no real user's data.
**The default card and the site-wide meta description say what the homepage
says, not their own version of it** — they had drifted to a joke about a tin
opener and "shared packing lists for group trips and events", describing a
group-only product long after solo trips became first-class, and nothing in
the three checks can catch marketing copy going stale. `SITE_DESCRIPTION`
(`src/lib/site-copy.ts`, deliberately import-free so static metadata
evaluation stays static) is the shared eyebrow; the card's headline is the
homepage hero, two sentences in Newsreader with the second a step quieter.
Its type size is set by the constraint that **each sentence must hold one
line** beside the 300px mark — resize the mark or the copy and it has to be
re-measured by rendering, not by construction. Never put an `images` key in
`layout.tsx`'s `openGraph`/`twitter`: the file convention owns `og:image`
and the `?<hash>` that makes scrapers drop the previous PNG, and naming
images by hand pins them to a stale URL forever.
**The landing page is "The Kit List" — the page built as the object these
groups already keep, printed.** Warm paper ground, hairline **rules instead
of cards**, numbered entries, marker notes in the margin, and one full-bleed
dark band for pacing. Full reasoning, the two concepts rejected and the
scoring: `docs/landing-redesign/`; the founder-review changes on top of it
are that folder's `implementation-report.md` **§Addendum**, which is where
to look before reinstating anything the older sections describe. The mark
sits directly on the paper — the luggage-tag surface and punched hole it
used to hang in are gone, deliberately, and `concepts.md`'s design-system
table still listing "one punched hole" is history, not a spec. Two rules
carry the art direction and are cheap to break by accident: **radius is
reserved for a device screen, an avatar and a pill button** (a new
`rounded-2xl border bg-surface` section puts the page straight back to the
eight-identical-cards version this replaced), and **section air is
deliberately uneven** (a tidy `space-y-*` across the sections would
reinstate the exact failure the rebuild fixed).

Marketing copy is **descriptive about people, not only about coverage**: the
page may never imply a member is expected to claim things, and it doesn't
explain mechanics a first-time visitor hasn't asked about yet (what an offer
does to the coverage maths belongs in the product). It also says nothing
about JavaScript — JS-off is an architectural invariant, not a consumer
benefit; the benefit is "nothing to install, it's a link".

Its product mockups are illustrative UI at 1:1 — real tokens, real sizes,
the Lake District sample trip's content — never a captured screenshot passed
off as evidence, and the URL line above the hero list stays because a bare
device silhouette reads as "there's an app to download". **The notation in
`landing-mocks.tsx` is copied from `ItemRow.tsx` and must stay pixel-honest**;
that includes anatomy, not just tokens — the dominant claimant bookends line
1 at the trailing edge, while meters, offers, gap chips and item badges wrap
on a right-aligned line 2. Its header lists the other specific rules (masked
settled dot with no visible status word; an offer keeps the amber gap ring and
adds a dashed chip; the amber ring *is* the gap signal — the row-level "Needs
someone" pill no longer exists in the app, only as a filter-chip label in
`GroupControls.tsx`). (Invite links never route through this page — they
land straight on `/join/[token]`'s own preview.)

**Each copy block states ONE feature, in the words its own specimen draws**
(Simon's review, 2026-08-08 — the pass is
`docs/pr-assets/wpt-landing-copy-simplify-fidelity/README.md`, which carries
the full before/after table and the capture method). Two rules, both cheap
to break while writing prose that reads well on its own:

- **Nothing may be named that the adjacent picture doesn't show.** The
  reported failure was a "dashed circle" nobody could find — because
  `LandingProductProof` was drawing one: an invented
  `border-dashed border-amber-deep` proof bullet a few pixels from the real
  amber gap ring it meant to echo. Those bullets are real product marks
  (`MARK.gap`, `.proof-partial-mark` = claimed, `.proof-covered-mark` =
  covered) and must stay so. Same class of bug in prose: a sentence promised
  "or offer a spare" over a screen with no offer chip on it (fixed by adding
  the chip), and another named a gazebo drawn two entries away.
- **On a phone, `LandingProductProof` is three separate static frames, one
  per beat** — the pinned stage only elects at `min-width: 1100px and
  min-height: 840px`, motion-safe. So a beat's copy may state the value its
  own frame shows (`7 of 11 sorted`) but never a value *moving* between two,
  which only the desktop stage animates. Verify per beat frame at 390px, not
  per page. Every number stays interpolated from `productProofCovered()`.

`scripts/capture-landing-copy.mjs` shoots each block beside its specimen at
both widths; its header documents the three traps (stage election height,
the fixed front-door reveal, and scroll-driven rows photographing blank in a
stitched full-section shot).

**A marketing specimen has two compositions, and the phone's is the loud
one** (decided 2026-08-08 — direction B of the landing mobile visual proposal). From `sm:` a
`Screen` is the inset 1px-ruled frame it always was and a `KitRow` is the
compact 20px-mark/15px-name scale — unchanged, byte for byte. Below `sm:`
`Screen`'s `bleed` drops the side rules so white reaches the phone's edges in
the app's own ruled-field shape (`border-t-2 border-t-ink`, hairline bottom,
no radius — the `GroupSections`/`MineRow` shape, NOT a new card), `joinTop`
turns a stacked pair into one field divided by a single rule, and every row
dimension steps up to the app's own (26px mark, 17px name, full-size avatars,
meters and chips). The reason is mechanical: `--text-lead` clamps to 17px at
390px, so a 15px row title was *smaller than the paragraph arguing against
it*. Both `Landing.tsx` and `/how-it-works` inherit the row scale (one system,
§Decision 2); only Landing passes `bleed`. Two things measured and worth not
rediscovering: the `sm:` frame reset restates width **and colour per side**
rather than trusting `sm:border` to out-cascade `border-t-2` (verified by
computed style at 768px), and making specimens bigger makes the page *taller*
per row — the 8% the mobile page shrank is entirely words and air (−1,220px)
against +343px of extra specimen. Don't chase a length target here by
deleting product rows; that is direction C, which was rejected.

An abstract-geometry hero is a documented failure here, not a fresh idea (visitors missed that the product was software at all), and the hero must show the product legibly at mobile widths. The philosophy underneath every hero so far is unchanged: cooperative packing across the whole trip, not one mechanic. The list of earlier heroes and why each went is in `docs/history/agents-md-history.md`.

The hero and logo no longer share literal geometry; the OG cards still do.
OG text renders in the site's own face (`src/lib/og-font.ts`'s `loadHanken`,
covering all four OG routes — the two synced files above plus
`src/app/lists/[slug]/opengraph-image.tsx` and
`src/app/debrief/[token]/opengraph-image.tsx`), not Satori's bundled
default — geometry and palette already carried the brand there and are
unchanged. Two Satori constraints shaped how: it doesn't support WOFF2 (the
format the app self-hosts at `public/fonts/`) or variable-font axes, so
`loadHanken` can't just point at that file — it asks Google Fonts' css2 API
for a single static instance at the weight the card needs
(`family=Hanken+Grotesk:wght@<weight>`) which, requested with no special
`User-Agent`, Google serves as a plain TTF rather than WOFF2. Falls back to
no custom font (Satori's bundled default) if either fetch fails, so a
network hiccup degrades typography rather than breaking the unfurl — **and
that silent fallback is why a change here has to be looked at**: a wrong
family name returns `[]` and every card still renders, just in the wrong
face. Fetch all four routes and check the PNGs. `metadataBase` comes
from `NEXT_PUBLIC_SITE_URL`, set in production to
`https://wepacktogether.com`.

The voice is a brand asset: plain, warm, concrete, British; specifics over
adjectives ("two lighters is never enough", never "seamless collaboration").
If new copy wouldn't survive being read aloud by a human to a friend,
rewrite it. And it is **descriptive, never prescriptive**: coverage
*informs* ("need 3, two covered") — it doesn't police what a group should
bring, because three stoves is fine if that's what the group wants; and
the platform adapts to how a group actually divides the work — planned
together on the sofa, or one person quietly sorting the lot — without
shouting about it. Compromise is part of cooperation, and the copy should
understand that quietly rather than prescribe togetherness.
