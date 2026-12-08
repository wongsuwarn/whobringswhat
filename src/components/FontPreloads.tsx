import { Fragment } from "react";

/**
 * Starts the two working faces downloading at parse time.
 *
 * Hanken sets every page's body copy. IBM Plex Mono appears in persistent
 * structural labels and state captions throughout the product and its latin
 * file is only 10 KB. Newsreader is deliberately not warmed globally: its
 * narrow first-contact/named-gathering role is absent from working screens
 * such as Account and My gear, and its variable latin subset is much larger.
 *
 * React hoists these links into `<head>`. Keep the hrefs paired with the
 * matching `@font-face` rules in globals.css.
 */
export function FontPreloads() {
  return (
    <Fragment>
      <link
        rel="preload"
        href="/fonts/hanken-grotesk-latin.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <link
        rel="preload"
        href="/fonts/ibm-plex-mono-latin-500.woff2"
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
    </Fragment>
  );
}
