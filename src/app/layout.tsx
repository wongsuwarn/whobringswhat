import type { Metadata } from "next";
import { FontPreloads } from "@/components/FontPreloads";
import { OfflineProvider } from "@/components/OfflineProvider";
import { SITE_DESCRIPTION } from "@/lib/site-copy";
import "./globals.css";

export const metadata: Metadata = {
  // Absolute URLs for OG images and the like. NEXT_PUBLIC_SITE_URL is set
  // in production (wepacktogether.com); the localhost fallback is only for
  // local dev, where it isn't set.
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  ),
  title: "Who Brings What",
  // The homepage's own eyebrow, word for word. A pasted link is most
  // people's first sight of the product, so the unfurl must not describe a
  // narrower product than the page it links to — this one said "group trips
  // and events" long after solo trips became a first-class case.
  description: SITE_DESCRIPTION,
  // Stated explicitly rather than left to Next's fallback from
  // title/description, so a scraper reading only the og:/twitter: block
  // can never land on a stale or absent sentence. Deliberately no `images`
  // key in either: the file convention (`opengraph-image.tsx`) owns
  // og:image and its cache-busting hash, and naming images here would
  // override that and pin scrapers to one URL across future card edits.
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Who Brings What",
    title: "Who Brings What",
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: "Who Brings What",
    description: SITE_DESCRIPTION,
  },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-canvas text-ink">
        {/* Working Hanken and the compact Plex state face appear throughout
            the site; Newsreader keeps its narrow, on-demand display role. */}
        <FontPreloads />
        <a
          href="#main-content"
          className="absolute left-4 top-0 z-50 -translate-y-full rounded-lg border border-hairline-strong bg-surface px-4 py-2.5 text-[14px] font-semibold text-ink shadow-sm focus:translate-y-4 focus:outline-none focus:ring-2 focus:ring-pine focus:ring-offset-2 focus:ring-offset-canvas"
        >
          Skip to content
        </a>
        <OfflineProvider />
        {children}
      </body>
    </html>
  );
}
