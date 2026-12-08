import Link from "next/link";
import { LogoMark, LogoWordmark } from "@/components/Logo";
import { AppHeaderNav } from "@/components/AppHeaderNav";

/**
 * The signed-in app's one piece of persistent chrome: home, and the places
 * that aren't a trip.
 *
 * It exists because a first-time user repeatedly asked "where is the
 * homepage, and how do I get back?" — Account and its destinations lived
 * only on the dashboard, so they vanished the moment she opened a trip, and
 * the way home was a breadcrumb wearing six different labels with two different
 * destinations. Whatever else a screen says, this row says the same thing
 * in the same place.
 *
 * "How it works" (added later, same reasoning) remains reachable after
 * signup via `/how-it-works`. Desktop has room to keep it in this row; on
 * mobile it lives under Account instead, leaving only the mark and Account
 * in persistent chrome. My gear is account-owned and stays under Account at
 * every width rather than appearing as a peer global destination.
 *
 * The mark is the home button. That's the ordinary web convention and it's
 * what people reach for; it does mean the mark now appears on trip pages,
 * which the brand rules previously ruled out — changed deliberately, and
 * the rule in AGENTS.md changed with it. Its matched padding/negative-margin
 * keeps the tap target at 30px without growing the header row (see
 * AGENTS.md, Styling).
 *
 * The product's name sits visibly beside the mark at every width, so a
 * guest who arrived from a link always knows where they are. The mark is
 * the `brand` damson on every page, including camping trips that keep the
 * Weather Slate palette everywhere else.
 *
 * Sign out deliberately isn't here: it's a once-in-a-while action that was
 * taking permanent space, and it now lives on the Account page it belongs
 * to.
 */
/**
 * `width` exists for pages whose content becomes marketing-width. The list
 * page uses `desktop-wide`, keeping the ordinary app width below `lg` and
 * aligning with its utility rail only once that rail appears. The default is
 * unchanged, so other app screens do not move.
 */
export function AppHeader({
  showOps = false,
  width = "app",
}: {
  showOps?: boolean;
  width?: "app" | "wide" | "desktop-wide";
}) {
  return (
    <header className="border-b border-hairline bg-surface/70">
      <div
        className={`mx-auto flex w-full items-center justify-between gap-4 px-5 py-2.5 ${
          width === "wide"
            ? "max-w-6xl sm:px-8"
            : width === "desktop-wide"
              ? "max-w-2xl sm:px-6 lg:max-w-6xl"
              : "max-w-2xl sm:px-6"
        }`}
      >
        <Link
          href="/"
          aria-label="Who Brings What — home"
          className="-m-1.5 flex min-w-0 items-center gap-2 p-1.5 text-brand transition-opacity hover:opacity-70"
        >
          <LogoMark size={18} className="shrink-0" />
          <LogoWordmark size={20} />
        </Link>

        <AppHeaderNav showOps={showOps} />
      </div>
    </header>
  );
}
