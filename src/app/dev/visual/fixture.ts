/**
 * SCRATCH — visual-regression POC only. Not shipped.
 *
 * A frozen fixture for the visual harness: fixed member ids (so
 * `personColor()` is pinned), fixed item ids, fixed ISO timestamps, no
 * relative dates, no network. Everything nondeterministic about the real
 * demo trip (`current_date + 21`, random member UUIDs) is gone by
 * construction.
 */
import type { ItemWithClaims, ListWithItems } from "@/types/models";

const T = "2026-01-01T12:00:00.000Z";

export const MEMBERS = {
  you: { id: "m-you-0000", display_name: "You", avatar_color: null },
  nadia: { id: "m-nadia-001", display_name: "Nadia", avatar_color: null },
  sophie: { id: "m-sophie-02", display_name: "Sophie", avatar_color: null },
  callum: { id: "m-callum-03", display_name: "Callum", avatar_color: null },
  freya: { id: "m-freya-004", display_name: "Freya", avatar_color: null },
  oliver: { id: "m-oliver-05", display_name: "Oliver", avatar_color: null },
} as const;

type MemberKey = keyof typeof MEMBERS;

const LIST_ID = "list-0001";

function claim(
  id: string,
  itemId: string,
  who: MemberKey,
  opts: {
    kind?: "assigned" | "offer";
    qty?: number;
    provisional?: boolean;
  } = {},
): ItemWithClaims["claims"][number] {
  return {
    id,
    item_id: itemId,
    trip_member_id: MEMBERS[who].id,
    quantity_claimed: opts.qty ?? 1,
    kind: opts.kind ?? "assigned",
    returned_at: null,
    created_at: T,
    updated_at: T,
    provisional: opts.provisional ?? false,
    member: { ...MEMBERS[who] },
  };
}

function item(
  id: string,
  name: string,
  over: Partial<ItemWithClaims> = {},
): ItemWithClaims {
  return {
    id,
    list_id: LIST_ID,
    name,
    category: "Kit",
    quantity_needed: 1,
    notes: null,
    status: "unclaimed",
    to_buy: false,
    charge_state: null,
    pack_last: false,
    for_member_id: null,
    is_gear: false,
    sort_order: 0,
    meal_id: null,
    created_by: null,
    created_at: T,
    updated_at: T,
    borrowed_from: null,
    borrowed_returned_at: null,
    dietary_tags: [],
    item_photo_url: null,
    item_photo_path: null,
    last_changed_by: null,
    last_changed_at: null,
    last_changed_field: null,
    claims: [],
    gear_photo_url: null,
    gear_photo_path: null,
    ...over,
  };
}

/**
 * The state matrix. Deliberately ordered so a reader scans DOWN a single
 * column of rows — which is the only way #200's row-to-row avatar drift
 * was ever visible.
 */
export const ITEMS: { label: string; item: ItemWithClaims }[] = [
  {
    label: "unclaimed, gap (nobody committed)",
    item: item("i-01", "Mallet"),
  },
  {
    label: "settled, single other committer",
    item: item("i-02", "Tent", {
      status: "claimed",
      claims: [claim("c-02", "i-02", "nadia")],
    }),
  },
  {
    label: "settled, own claim, packed",
    item: item("i-03", "Sleeping bag", {
      status: "packed",
      claims: [claim("c-03", "i-03", "you")],
    }),
  },
  {
    label: "settled, cluster (3 other committers, unset quantity)",
    item: item("i-04", "Picnic blanket", {
      quantity_needed: null,
      status: "claimed",
      claims: [
        claim("c-04a", "i-04", "sophie"),
        claim("c-04b", "i-04", "callum"),
        claim("c-04c", "i-04", "freya"),
      ],
    }),
  },
  {
    label: "pending, single other committer (partial coverage)",
    item: item("i-05", "Camping chairs", {
      quantity_needed: 6,
      status: "claimed",
      claims: [claim("c-05", "i-05", "sophie", { qty: 4 })],
    }),
  },
  {
    label: "pending, multiple committers (split commitment)",
    item: item("i-06", "Firewood bundles", {
      quantity_needed: 8,
      status: "claimed",
      claims: [
        claim("c-06a", "i-06", "sophie", { qty: 2 }),
        claim("c-06b", "i-06", "callum", { qty: 2 }),
        claim("c-06c", "i-06", "oliver", { qty: 1 }),
      ],
    }),
  },
  {
    label: "offer only (never closes a gap)",
    item: item("i-07", "Gazebo", {
      claims: [claim("c-07", "i-07", "oliver", { kind: "offer" })],
    }),
  },
  {
    label: "provisional carried-forward claim",
    item: item("i-08", "Cool-bag", {
      status: "claimed",
      claims: [claim("c-08", "i-08", "nadia", { provisional: true })],
    }),
  },
  {
    label: "packed but partial (packed AND still a gap, 0116)",
    item: item("i-09", "Water bottles", {
      quantity_needed: 4,
      status: "packed",
      claims: [claim("c-09", "i-09", "you", { qty: 2 })],
    }),
  },
  {
    label: "badges: to_buy + pack_last + charge_state flat",
    item: item("i-10", "Speaker", {
      to_buy: true,
      pack_last: true,
      charge_state: "needs_charge",
      is_gear: true,
      claims: [claim("c-10", "i-10", "you")],
      status: "claimed",
    }),
  },
  {
    label: "badge only: charge_state, viewer's sole claim",
    item: item("i-15", "Bluetooth speaker", {
      charge_state: "needs_charge",
      is_gear: true,
      claims: [claim("c-15", "i-15", "you")],
      status: "claimed",
    }),
  },
  {
    label: "badge only: to_buy, no other row content",
    item: item("i-16", "Charcoal", { to_buy: true }),
  },
  {
    label: "dietary badges (5 tags), long name, notes",
    item: item("i-11", "Supermarket own-brand oat milk cartons", {
      category: "Food",
      dietary_tags: ["vegan", "vegetarian", "nut-free", "dairy-free", "gluten-free"],
      notes: "The blue one, not the barista one",
      status: "claimed",
      claims: [claim("c-11", "i-11", "freya")],
    }),
  },
  {
    label: "skipped (not_needed)",
    item: item("i-12", "Marshmallow forks", { status: "not_needed" }),
  },
  {
    label: "borrowed from outside + own settled claim",
    item: item("i-13", "Roof box", {
      borrowed_from: "next door",
      is_gear: true,
      status: "claimed",
      claims: [claim("c-13", "i-13", "you")],
    }),
  },
  {
    label: "unset quantity, single committer bringing 3",
    item: item("i-14", "Bags of ice", {
      quantity_needed: null,
      status: "claimed",
      claims: [claim("c-14", "i-14", "callum", { qty: 3 })],
    }),
  },
];

export const FIXTURE_LIST: ListWithItems = {
  id: LIST_ID,
  trip_id: "trip-0001",
  name: "Packing",
  subgroup_id: null,
  owner_member_id: null,
  created_by: null,
  created_at: T,
  items: ITEMS.map((r) => r.item),
} as unknown as ListWithItems;
