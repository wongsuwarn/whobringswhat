import Link from "next/link";
import { LogoLockup } from "@/components/Logo";

/**
 * The branded not-found frame. The root 404 and a dead invite or debrief
 * link share it so a bad address and a bad capability token look like one
 * page, with only the words changing.
 */
export function MissingPage({
  title,
  children,
  homeLabel,
}: {
  title: React.ReactNode;
  children: React.ReactNode;
  homeLabel: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-md px-6 py-16">
      <div className="mb-4 flex justify-center">
        <LogoLockup size={22} />
      </div>
      <main
        id="main-content"
        tabIndex={-1}
        className="border-t border-hairline-strong pt-6"
      >
        <h1 className="text-[26px] font-bold text-ink">{title}</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{children}</p>
        <Link
          href="/"
          className="mt-5 inline-block rounded-full bg-pine px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep"
        >
          {homeLabel}
        </Link>
      </main>
      <p className="mt-4 text-center text-[12.5px] text-faint">
        Questions?{" "}
        <a
          href="mailto:hello@wepacktogether.com"
          className="text-muted underline underline-offset-2 hover:text-pine"
        >
          hello@wepacktogether.com
        </a>
      </p>
    </div>
  );
}
