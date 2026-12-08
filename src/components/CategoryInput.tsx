import { categorySuggestions } from "@/lib/categories";

/**
 * A blank "Category" box asks people to invent a taxonomy before they've seen
 * what it's for, and freeform text fragments across a group — one person types
 * "Kitchen", the next types "Cooking", and the same shelf becomes two sections.
 * Offering the trip's existing categories fixes both: it shows what belongs in
 * the field and keeps everyone on one vocabulary.
 */
export function CategoryInput({
  used,
  defaultValue,
  id = "category-suggestions",
  className,
  onChange,
}: {
  /** Categories already in use across the trip. */
  used: string[];
  defaultValue?: string;
  id?: string;
  className?: string;
  /** Optional — lets a client-component caller mirror the live value elsewhere without making this input controlled. */
  onChange?: (value: string) => void;
}) {
  const options = categorySuggestions(used);

  return (
    <>
      <input
        name="category"
        list={id}
        defaultValue={defaultValue}
        placeholder="Category"
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
        className={
          className ??
          "w-28 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
        }
      />
      <datalist id={id}>
        {options.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
    </>
  );
}
