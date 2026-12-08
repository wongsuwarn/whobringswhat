import type { ItemWithClaims, ListWithItems, TripMember } from "@/types/models";

type Claim = ItemWithClaims["claims"][number];

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

export function makeClaim(overrides: Partial<Claim> = {}): Claim {
  const trip_member_id = overrides.trip_member_id ?? "member-1";
  return {
    id: nextId("claim"),
    item_id: overrides.item_id ?? "item-1",
    trip_member_id,
    quantity_claimed: 1,
    kind: "assigned",
    returned_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    provisional: false,
    member: { id: trip_member_id, display_name: "Someone", avatar_color: null },
    ...overrides,
  };
}

export function makeItem(
  overrides: Partial<ItemWithClaims> = {},
): ItemWithClaims {
  return {
    id: nextId("item"),
    list_id: "list-1",
    name: "Tent",
    category: null,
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
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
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
    ...overrides,
  };
}

export function makeList(
  overrides: Partial<ListWithItems> = {},
): ListWithItems {
  return {
    id: nextId("list"),
    trip_id: "trip-1",
    name: "Bring",
    kind: "packing",
    sort_order: 0,
    forked_from_template_id: null,
    subgroup_id: null,
    owner_member_id: null,
    created_at: "2026-01-01T00:00:00Z",
    items: [],
    ...overrides,
  };
}

export function makeMember(overrides: Partial<TripMember> = {}): TripMember {
  return {
    id: nextId("member"),
    trip_id: "trip-1",
    subgroup_id: null,
    user_id: null,
    display_name: "Someone",
    role: "member",
    is_dependent: false,
    joined_at: "2026-01-01T00:00:00Z",
    person_key: null,
    avatar_color: null,
    anonymize_name: false,
    invited_email: null,
    invite_pending: false,
    ...overrides,
  };
}
