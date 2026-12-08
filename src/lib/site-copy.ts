/**
 * Front-door copy that has to be identical in more than one place.
 *
 * `SITE_DESCRIPTION` is the homepage's own eyebrow, word for word
 * (`src/components/Landing.tsx` renders this constant directly above the
 * hero). It is also the site-wide meta description and the supporting line on the default share
 * card, so a link pasted into a chat describes the same product the page it
 * opens describes. Deliberately a plain string with no imports: it is read
 * during static metadata evaluation, where pulling in anything
 * request-scoped (`next/headers`, as `src/lib/site.ts` does) would opt the
 * whole app out of static rendering.
 *
 * If the homepage eyebrow is rewritten, rewrite this in the same commit —
 * same rule /trust and the front-door lines already follow.
 */
export const SITE_DESCRIPTION = "Plan who brings what to a shared meal";
