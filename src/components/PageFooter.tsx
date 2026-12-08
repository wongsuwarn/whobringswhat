import Link from "next/link";

const linkClass = "text-muted underline underline-offset-2 hover:text-pine";

/**
 * `tone` used to pick between two separate ink tokens (the app's own
 * `--color-faint` measured below WCAG AA on the marketing pages' paper
 * ground, so marketing got its own AA-passing `--color-quiet`). The
 * slice-8 tidy-up unified the two onto one token, so both tones render
 * identically now — kept as a prop rather than removed, since a future
 * ground change could reintroduce the same contrast problem this once
 * fixed.
 */
const toneClass = {
  app: "text-faint",
  marketing: "text-faint",
} as const;

/**
 * The recurring "Questions? / how we treat your stuff / privacy / terms"
 * closing line, reused across front-door and account pages. Page-specific
 * reassurance copy (signup's email note, join's "what am I signing up for?"
 * line) lives inline where the hesitation actually happens and is not part
 * of this component — this is only the generic bit at the bottom.
 */
export function PageFooter({
  email = true,
  trust = false,
  legal = false,
  className = "mt-8",
  tone = "app",
}: {
  email?: boolean;
  trust?: boolean;
  legal?: boolean;
  className?: string;
  tone?: keyof typeof toneClass;
}) {
  const emailPart: React.ReactNode = email ? (
    <span key="email">
      Questions?{" "}
      <a href="mailto:hello@wepacktogether.com" className={linkClass}>
        hello@wepacktogether.com
      </a>
    </span>
  ) : null;

  const linkParts: React.ReactNode[] = [];
  if (trust) {
    linkParts.push(
      <Link key="trust" href="/trust" className={linkClass}>
        How we treat your stuff
      </Link>,
    );
  }
  if (legal) {
    linkParts.push(
      <Link key="privacy" href="/privacy" className={linkClass}>
        Privacy
      </Link>,
      <Link key="terms" href="/terms" className={linkClass}>
        Terms
      </Link>,
    );
  }

  const joinParts = (list: React.ReactNode[]) =>
    list.flatMap((part, i) => (i === 0 ? [part] : [<span key={`sep-${i}`}> · </span>, part]));

  const textClass = `text-[12.5px] ${toneClass[tone]} ${className}`;

  if (email && linkParts.length > 1) {
    return (
      <footer>
        <p className={textClass}>
          <span className="block">{emailPart}</span>
          <span className="block">{joinParts(linkParts)}</span>
        </p>
      </footer>
    );
  }

  const allParts = emailPart ? [emailPart, ...linkParts] : linkParts;

  return (
    <footer>
      <p className={textClass}>{joinParts(allParts)}</p>
    </footer>
  );
}
