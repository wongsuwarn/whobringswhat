/**
 * A single-day event's "dish" form has two genuinely different shapes —
 * bringing a dish, or eating out instead — that don't make sense shown at
 * once under a heading that only names one of them. These are radios
 * (`contribution_mode`) that appear before their panels, so a plain CSS
 * sibling selector (`peer-checked/…`) does the showing and hiding, same
 * pattern as `TripWhenFields`: no JavaScript, works with scripts off, and
 * whichever panel is checked is the one the server trusts (see
 * `resolveMealNameAndVenue` in `../app/trips/[tripId]/actions.ts`).
 *
 * The radios, the two tab labels and both panels are all direct children of
 * one flex-wrap row — `peer-checked/…` only reaches true siblings, not
 * anything nested inside a wrapper, so nothing here can be grouped in its
 * own sub-div the way it visually reads. Each panel carries `w-full` to
 * force it onto its own line, the same trick `TripWhenFields` does with
 * `col-span-3` in its grid.
 *
 * The schema only has one `name` column, so each panel gets its own input
 * (`name` for a dish, `venue_name` for a place) rather than sharing one —
 * two inputs sharing a `name` attribute would both submit, and the hidden
 * one (often empty) would win over what the visible one collected.
 *
 * `idPrefix` keeps the radio ids unique when more than one of these appears
 * on a page (one per existing dish's edit form, plus the add form).
 *
 * Neither name input carries `required`: a `display: none` field is still
 * "will-validate" in some engines even though it's unreachable, so the
 * inactive panel's own required field silently blocks submission of the
 * active one. `resolveMealNameAndVenue`/`addMealAction` already reject an
 * empty name server-side, matching every other required-in-practice field
 * in this codebase that doesn't force the point client-side too.
 */
export function DishContributionFields({
  idPrefix,
  initialMode = "dish",
  dishName = "",
  venueName = "",
  venuePostcode = "",
}: {
  idPrefix: string;
  initialMode?: "dish" | "eating_out";
  dishName?: string;
  venueName?: string;
  venuePostcode?: string;
}) {
  const field =
    "min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none";
  const tab =
    "flex-1 cursor-pointer rounded-lg border border-hairline-strong px-3 py-2 text-center text-[13px] font-medium text-muted transition-colors hover:text-pine";

  return (
    <div className="flex flex-wrap gap-2">
      <input
        type="radio"
        id={`${idPrefix}-dish`}
        name="contribution_mode"
        value="dish"
        defaultChecked={initialMode === "dish"}
        className="peer/dish sr-only"
      />
      <input
        type="radio"
        id={`${idPrefix}-out`}
        name="contribution_mode"
        value="eating_out"
        defaultChecked={initialMode === "eating_out"}
        className="peer/out sr-only"
      />
      <label
        htmlFor={`${idPrefix}-dish`}
        className={`${tab} peer-checked/dish:border-pine peer-checked/dish:bg-pine peer-checked/dish:text-white peer-checked/dish:hover:text-white`}
      >
        Bringing something
      </label>
      <label
        htmlFor={`${idPrefix}-out`}
        className={`${tab} peer-checked/out:border-pine peer-checked/out:bg-pine peer-checked/out:text-white peer-checked/out:hover:text-white`}
      >
        Eating out instead
      </label>

      <input
        name="name"
        defaultValue={dishName}
        aria-label="Dish name"
        placeholder="Coronation chicken"
        className={`${field} hidden w-full peer-checked/dish:block`}
      />

      <input
        name="venue_name"
        defaultValue={venueName}
        aria-label="Where you're eating"
        placeholder="The Anchor"
        className={`${field} hidden peer-checked/out:block`}
      />
      <input
        name="venue_postcode"
        defaultValue={venuePostcode}
        autoComplete="postal-code"
        autoCapitalize="characters"
        aria-label="Postcode, for directions"
        placeholder="Postcode"
        className="hidden w-32 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none peer-checked/out:block"
      />
    </div>
  );
}
