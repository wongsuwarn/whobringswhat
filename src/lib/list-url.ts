export type Group = "category" | "person";

/**
 * Builds a list-detail URL from its independent axes (status filter,
 * category, person, search, select mode, and category/person grouping).
 * Shared between the server-rendered page and the client-side group toggle
 * (`GroupViewProvider` and friends) so both compute the exact same URL for
 * the exact same inputs — the toggle's optimistic `pushState` must match
 * what a full server re-render would have produced.
 */
export function listUrl(
  base: string,
  over: {
    filter?: string | null;
    category?: string | null;
    who?: string | null;
    query?: string | null;
    select?: boolean;
    group?: Group | null;
  } = {},
): string {
  const params = new URLSearchParams();
  if (over.filter && over.filter !== "all") params.set("filter", over.filter);
  if (over.category) params.set("category", over.category);
  if (over.who) params.set("who", over.who);
  if (over.query) params.set("q", over.query);
  if (over.select) params.set("select", "1");
  if (over.group === "person") params.set("group", "person");
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
