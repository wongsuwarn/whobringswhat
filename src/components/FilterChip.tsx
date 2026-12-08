import Link from "next/link";

export function FilterChip({
  href,
  active,
  tone = "neutral",
  children,
}: {
  href: string;
  active: boolean;
  /** "quiet" is for a secondary row (e.g. category) that shouldn't compete with a primary filter row. */
  tone?: "neutral" | "amber" | "quiet";
  children: React.ReactNode;
}) {
  const shape =
    tone === "quiet"
      ? "rounded-full px-2.5 py-1 text-[12.5px] transition-colors border"
      : "rounded-full px-3 py-1.5 text-[13px] transition-colors border";

  if (active) {
    return (
      <Link
        href={href}
        className={`${shape} ${
          tone === "quiet"
            ? "border-pine bg-pine-soft font-medium text-pine-deep"
            : "border-pine bg-pine text-white"
        }`}
      >
        {children}
      </Link>
    );
  }
  return (
    <Link
      href={href}
      className={`${shape} ${
        tone === "amber"
          ? "border-amber-line bg-amber-soft text-amber-deep hover:border-amber"
          : tone === "quiet"
            ? "border-hairline text-muted hover:border-pine hover:text-pine"
            : "border-hairline-strong text-muted hover:border-pine hover:text-pine"
      }`}
    >
      {children}
    </Link>
  );
}
