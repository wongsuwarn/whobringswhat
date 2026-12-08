/**
 * Opts one document into cross-document (MPA) view transitions, so moving
 * between the front-door pages carries the ground and the mark across
 * instead of cutting.
 *
 * ── WHY IT IS A COMPONENT AND NOT A LINE IN globals.css ──────────────
 * `@view-transition` is document-level: it cannot be scoped by a selector.
 * `globals.css` is loaded by every screen, so putting it there would opt the
 * authenticated app in too — and with JavaScript off a server-action POST
 * followed by a redirect *is* a cross-document navigation, which would mean
 * every no-JS tick on a packing list crossfading. Rendering the at-rule from
 * a component keeps the opt-in to the pages that asked for it. React hoists
 * the `<style>` and dedupes it by `href`.
 *
 * The scoping is then free, because a cross-document transition only happens
 * when BOTH the outgoing and the incoming document opt in. Landing → signup
 * transitions; landing → a trip does not; a trip → a trip never can.
 *
 * ── WHAT ACTUALLY TRANSITIONS ────────────────────────────────────────
 * Only real document navigations, which in a Next.js app means: a plain
 * `<a href>` (the marketing pages' outbound links are deliberately plain
 * anchors for this reason — see `Landing.tsx`), a form POST that redirects,
 * a reload, and Back/Forward across those. A `next/link` navigation inside
 * this set stays a same-document router push and is untouched — measured, not
 * assumed. That is a graceful superset rather than a gap: nothing regresses,
 * some journeys gain.
 *
 * Reduced motion is handled in `globals.css` (the `::view-transition-*`
 * zero-duration override), not here: by the time this document's stylesheet
 * is read the *outgoing* page's snapshot has already been taken, so the
 * opt-out has to be a rule the transition itself obeys rather than a
 * condition on the at-rule. Browsers without the API ignore the whole thing
 * and navigate normally.
 */
export function ViewTransitionOptIn() {
  return (
    <style href="vt-optin" precedence="high">
      {"@view-transition { navigation: auto; }"}
    </style>
  );
}
