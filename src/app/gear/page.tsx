import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCrewGear, getMyGear } from "@/lib/data/gear";
import { isFounder } from "@/lib/ops/founder";
import { AppHeader } from "@/components/AppHeader";
import { CategoryInput } from "@/components/CategoryInput";
import { FilterChip } from "@/components/FilterChip";
import { BagIcon, PencilIcon, SearchIcon, TrashIcon, UsersIcon, XIcon } from "@/components/icons";
import { GearSharedToggle } from "@/components/GearSharedToggle";
import { PageFooter } from "@/components/PageFooter";
import { SubmitButton } from "@/components/SubmitButton";
import { timeAgoLabel } from "@/lib/dates";
import { MY_GEAR_DESTINATION } from "@/lib/navigation";
import type { CrewGear, PersonGear } from "@/types/models";
import { addMyGearAction, deleteMyGearAction, setMyGearSharedAction } from "./actions";

/**
 * Your own gear, across every trip — not a one-off "usually brought"
 * suggestion, but somewhere to see the whole inventory, add to it before
 * you've ever packed the thing, and clear out what's wrong. Person-scoped
 * only (see AGENTS.md) — there's no household equivalent yet.
 */
export default async function GearPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; category?: string; q?: string }>;
}) {
  const { error, category: categoryParam, q: qParam } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fgear");

  const [gear, crewGear] = await Promise.all([getMyGear(supabase), getCrewGear(supabase)]);
  const resolvePhotoUrl = (g: { photo_path: string | null; photo_url: string | null }) =>
    g.photo_path
      ? supabase.storage.from("gear-photos").getPublicUrl(g.photo_path).data.publicUrl
      : g.photo_url;

  const crewByPerson = new Map<string, { display_name: string; items: CrewGear[] }>();
  for (const g of crewGear) {
    const entry = crewByPerson.get(g.person_key);
    if (entry) entry.items.push(g);
    else crewByPerson.set(g.person_key, { display_name: g.display_name, items: [g] });
  }

  // Category chips and search only earn their place once a library is big
  // enough that a flat list is a chore to scan — same threshold logic as
  // the list-detail page's own filter/search row.
  const base = "/gear";
  const activeCategory = categoryParam?.trim() || null;
  const query = qParam?.trim() ?? "";
  const showSearch = gear.length > 12 || Boolean(query);

  const urlFor = (over: { category?: string | null; q?: string | null } = {}) => {
    const cat = over.category !== undefined ? over.category : activeCategory;
    const q = over.q !== undefined ? over.q : query;
    const params = new URLSearchParams();
    if (cat) params.set("category", cat);
    if (q) params.set("q", q);
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const matchesQuery = (g: PersonGear) => {
    if (!query) return true;
    const needle = query.toLowerCase();
    return (
      g.name.toLowerCase().includes(needle) ||
      (g.category ?? "").toLowerCase().includes(needle)
    );
  };

  const inScope = gear.filter(matchesQuery);

  const categoryCounts = new Map<string, number>();
  for (const g of inScope) {
    const key = g.category ?? "Other";
    categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1);
  }
  const categoryNames = [...categoryCounts.keys()].sort((a, b) => a.localeCompare(b));

  const visibleGear = inScope.filter(
    (g) => !activeCategory || (g.category ?? "Other") === activeCategory,
  );

  const byCategory = new Map<string, PersonGear[]>();
  for (const g of visibleGear) {
    const key = g.category ?? "Other";
    byCategory.set(key, [...(byCategory.get(key) ?? []), g]);
  }

  // A header over the only group is noise — grouping only earns its keep
  // once there's more than one group to tell apart.
  const showCategoryHeaders = byCategory.size > 1;

  return (
    <>
      <AppHeader showOps={isFounder(user.email)} />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-2xl px-6 py-12"
      >
      <h1 className="flex items-center gap-2 text-[26px] font-bold text-ink">
        <BagIcon className="h-5 w-5 shrink-0 text-pine" />
        {MY_GEAR_DESTINATION.label}
      </h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
        What you&apos;ve packed before, remembered for next time — and
        anything you want to add before you&apos;ve packed it once. Tap the
        eye on anything you want your crew to see — nothing else about you or
        your trips, and you can turn it off any time.
      </p>

      {error && (
        <p className="mt-6 bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      <form
        action={addMyGearAction}
        className="mt-6 flex flex-wrap items-end gap-2 border-b border-hairline pb-6"
      >
        <label className="flex flex-1 flex-col gap-1.5">
          <span className="stencil text-faint">Name</span>
          <input
            name="name"
            required
            placeholder="e.g. cool box"
            className="rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] placeholder:text-faint focus:border-pine focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">Category</span>
          <CategoryInput
            used={[]}
            id="gear-category-suggestions"
            className="w-32 rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] focus:border-pine focus:outline-none"
          />
        </label>
        <SubmitButton className="rounded-full bg-pine px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-pine-deep">
          Add
        </SubmitButton>
      </form>

      {/* Category chips earn their place once the library is long enough
          that scrolling to one section is a chore. */}
      {categoryNames.length > 1 && (
        <div className="mt-6 flex flex-wrap gap-2">
          <FilterChip
            href={urlFor({ category: null })}
            active={activeCategory === null}
            tone="quiet"
          >
            Everything
          </FilterChip>
          {categoryNames.map((name) => (
            <FilterChip
              key={name}
              href={urlFor({ category: name })}
              active={activeCategory === name}
              tone="quiet"
            >
              {name} · {categoryCounts.get(name)}
            </FilterChip>
          ))}
        </div>
      )}

      {showSearch && (
        <form
          method="get"
          className={`flex items-center gap-2 ${categoryNames.length > 1 ? "mt-3" : "mt-6"}`}
        >
          {activeCategory && <input type="hidden" name="category" value={activeCategory} />}
          <input
            name="q"
            defaultValue={query}
            placeholder="Search your gear…"
            aria-label="Search your gear"
            className="min-w-32 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-1.5 text-[13.5px] placeholder:text-faint focus:border-pine focus:outline-none"
          />
          <SubmitButton
            aria-label="Search"
            title="Search"
            className="shrink-0 rounded-lg border border-hairline-strong p-1.5 text-muted transition-colors hover:border-pine hover:text-pine"
          >
            <SearchIcon className="h-4 w-4" />
          </SubmitButton>
          {query && (
            <Link
              href={urlFor({ q: null })}
              aria-label="Clear search"
              title="Clear search"
              className="-m-1 shrink-0 p-1 text-faint hover:text-ink"
            >
              <XIcon className="h-4 w-4" />
            </Link>
          )}
        </form>
      )}

      {gear.length === 0 ? (
        <p className="mt-6 text-[13.5px] leading-relaxed text-muted">
          Nothing here yet. Gear you pack on a trip shows up here
          automatically once it&apos;s marked packed — or add something
          above.
        </p>
      ) : visibleGear.length === 0 ? (
        <p className="mt-6 text-[13.5px] leading-relaxed text-muted">
          Nothing matches.{" "}
          <Link href={base} className="text-pine underline underline-offset-2">
            Show all
          </Link>
        </p>
      ) : (
        // Kit List: the shelf is a ruled "list material" field — same
        // shape as GroupSections/MineRow — rather than a stack of
        // individually-bordered cards.
        <div className="mt-6 border-t-2 border-b border-t-ink border-b-hairline-strong bg-surface">
          {[...byCategory.entries()].map(([categoryName, items], idx) => (
            <div key={categoryName}>
              {showCategoryHeaders && (
                <h2
                  className={`stencil px-4 pb-1.5 text-faint ${
                    idx > 0 ? "mt-2 border-t border-hairline pt-4" : "pt-3"
                  }`}
                >
                  {categoryName}
                </h2>
              )}
              <ul>
                {items.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3 last:border-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {resolvePhotoUrl(g) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolvePhotoUrl(g)!}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-lg border border-hairline object-cover"
                        />
                      ) : (
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-hairline bg-canvas">
                          <BagIcon className="h-5 w-5 text-faint" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-[14.5px] font-medium text-ink">
                          {g.name}
                        </p>
                        <p className="mt-0.5 text-[12.5px] text-faint">
                          {g.category ? `${g.category} · ` : ""}
                          {g.times_brought > 0
                            ? `Brought ${g.times_brought} time${g.times_brought === 1 ? "" : "s"}`
                            : "Not packed yet"}
                          {g.last_trip_name
                            ? ` · last on ${g.last_trip_name}${
                                g.last_trip_start
                                  ? ` (${timeAgoLabel(g.last_trip_start)})`
                                  : ""
                              }`
                            : ""}
                          {g.shared ? " · visible to your crew" : ""}
                        </p>
                      </div>
                    </div>
                    <span className="flex shrink-0 items-center gap-3">
                      <GearSharedToggle id={g.id} shared={g.shared} action={setMyGearSharedAction} />
                      <Link
                        href={`/gear/${g.id}/edit`}
                        aria-label="Edit"
                        title="Edit"
                        className="-m-1 p-1 text-faint transition-colors hover:text-ink"
                      >
                        <PencilIcon className="h-4 w-4" />
                      </Link>
                      <form action={deleteMyGearAction} className="flex">
                        <input type="hidden" name="id" value={g.id} />
                        <SubmitButton
                          aria-label="Delete"
                          title="Delete"
                          className="-m-1 p-1 text-faint transition-colors hover:text-danger"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </SubmitButton>
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <div className="mt-10 border-t border-hairline pt-6">
        <h2 className="flex items-center gap-2 text-[18px] font-bold text-ink">
          <UsersIcon className="h-4 w-4 shrink-0 text-pine" />
          Your crew&apos;s gear
        </h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-faint">
          People you&apos;ve shared a trip with, who&apos;ve chosen to
          share something. If a name wasn&apos;t linked to the same
          account across trips, they might be missing.
        </p>
        {crewByPerson.size === 0 ? (
          <p className="mt-4 text-[13.5px] leading-relaxed text-muted">
            Nobody&apos;s shared anything with you yet. Tap the eye on one of
            your own things above and your crew sees the same shelf.
          </p>
        ) : (
          <div className="mt-4 border-t-2 border-b border-t-ink border-b-hairline-strong bg-surface">
            {[...crewByPerson.entries()].map(([personKey, person], idx) => (
              <div key={personKey}>
                <h3
                  className={`stencil px-4 pb-1.5 text-faint ${
                    idx > 0 ? "mt-2 border-t border-hairline pt-4" : "pt-3"
                  }`}
                >
                  {person.display_name}
                </h3>
                <ul>
                  {person.items.map((g) => (
                    <li
                      key={g.gear_id}
                      className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-0"
                    >
                      {resolvePhotoUrl(g) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolvePhotoUrl(g)!}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-lg border border-hairline object-cover"
                        />
                      ) : (
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-hairline bg-canvas">
                          <BagIcon className="h-5 w-5 text-faint" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-[14.5px] font-medium text-ink">
                          {g.name}
                        </p>
                        {g.category && (
                          <p className="mt-0.5 text-[12.5px] text-faint">
                            {g.category}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

        <PageFooter trust legal />
      </main>
    </>
  );
}
