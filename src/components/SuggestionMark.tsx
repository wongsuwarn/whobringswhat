/**
 * The mark for an idea nobody has promised: a dotted ring, like an empty
 * place setting. Deliberately quieter than a person's promise (a solid dot)
 * and a gap (the rust ring), so an idea can sit in the same column as real
 * dishes without being mistaken for one. No hooks — usable from server and
 * client trees alike.
 */
export function SuggestionMark({
  className = "",
  small = false,
}: {
  className?: string;
  small?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block ${small ? "h-3.5 w-3.5" : "h-[18px] w-[18px]"} flex-none rounded-full border-[1.5px] border-dotted border-faint ${className}`}
    />
  );
}
