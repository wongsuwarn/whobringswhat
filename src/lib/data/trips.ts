import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/lib/ids";
import type {
  DatePrecision,
  DietaryTag,
  GearSuggestion,
  Item,
  ItemClaim,
  ItemWithClaims,
  List,
  ListTemplate,
  ListWithItems,
  Meal,
  NextTimeNote,
  TemplateItem,
  Trip,
  TripKind,
  TripMember,
  TripSubgroup,
} from "@/types/models";

// Live Supabase equivalents of src/lib/data/mock.ts, same shapes/signatures
// (minus the client param) so pages read identically either way.

// The nested trip_members embed goes through trip_members_visible (0090) so
// a claimant chip on a dependent's item never leaks the real name to a
// viewer outside that dependent's household — same reasoning as
// ITEMS_VISIBLE_EMBED below, aliased back to `trip_members` so the reshaping
// in toItemWithClaims doesn't need to change.
const ITEMS_WITH_CLAIMS_SELECT = `
  *,
  item_claims (
    *,
    trip_members:trip_members_visible ( id, display_name, avatar_color )
  )
`;

// Embeds through `items_visible` (migration 0081), not the raw `items`
// table: that view masks `status = 'packed'` down to `'claimed'` for
// everyone except the item's own claimant, so "packed" stays private. The
// `items:` alias keeps the response keyed exactly as `items`, so nothing
// downstream (toItemWithClaims, every consumer of ListWithItems) needs to
// change. PostgREST infers the view's foreign keys from its base table as
// long as the FK columns are in the view's own top-level SELECT — confirmed
// against the live project before relying on it.
//
// The raw-`items` REST gap this used to describe is closed (migration
// 0084): `items_visible` no longer runs `security_invoker`, the two SELECT
// policies that used to reference `items` directly in their own USING
// clause (`item_claims`, `trip_messages`) were refactored onto dedicated
// security-definer predicates instead, and `authenticated`/`anon` had their
// table-level SELECT on raw `items` revoked. A direct `GET
// /rest/v1/items?select=status` now gets `permission denied for table
// items` — any read must go through this view. See AGENTS.md's "The
// raw-table-read gap is closed" section for the full history (0081 → 0082
// reverted by 0083 → 0084 landed the real fix).
const ITEMS_VISIBLE_EMBED = `items:items_visible(${ITEMS_WITH_CLAIMS_SELECT})`;

/**
 * Items sort alphabetically by name — manual reordering (items.sort_order,
 * the move_item RPC) was removed from the item sheet in favour of this; the
 * column and RPC stay in the schema, just unused for display order.
 */
function byName(a: ItemWithClaims, b: ItemWithClaims) {
  const cmp = a.name.localeCompare(b.name);
  if (cmp !== 0) return cmp;
  return a.created_at.localeCompare(b.created_at);
}

// Supabase returns nested relations keyed by table name (item_claims,
// trip_members) — reshape into the ItemWithClaims/`claims[].member` shape
// the UI expects.
function toItemWithClaims(row: Record<string, unknown>): ItemWithClaims {
  const claimsRaw = (row.item_claims as Record<string, unknown>[]) ?? [];
  const { item_claims: _drop, ...item } = row;
  void _drop;
  return {
    ...(item as unknown as ItemWithClaims),
    claims: claimsRaw.map((c) => {
      const { trip_members, ...claim } = c;
      return {
        ...claim,
        member: trip_members,
      } as ItemWithClaims["claims"][number];
    }),
  };
}

export async function getUserTrips(
  supabase: SupabaseClient,
  userId: string,
): Promise<Trip[]> {
  const { data, error } = await supabase
    .from("trip_members")
    .select("trips(*)")
    .eq("user_id", userId);

  if (error) throw error;
  return (data ?? [])
    .map((row) => row.trips as unknown as Trip)
    .filter(Boolean);
}

export async function createTrip(
  supabase: SupabaseClient,
  input: {
    name: string;
    type: string | null;
    start_date: string | null;
    end_date: string | null;
    date_precision?: DatePrecision;
    location?: string | null;
    name_is_auto?: boolean;
    kind?: TripKind;
    start_time?: string | null;
    postcode?: string | null;
    display_name: string;
  },
): Promise<Trip> {
  // Routed through an RPC (security definer function) rather than a direct
  // .insert() — direct-table INSERT/UPDATE RLS checks don't reliably see
  // auth.uid() on this project (Supabase platform bug tied to ECC JWT
  // signing keys, https://github.com/supabase/supabase/issues/43066); the
  // function computes auth.uid() itself and does the insert server-side.
  const { data: trip, error } = await supabase.rpc("create_trip_with_owner", {
    p_name: input.name,
    p_type: input.type,
    p_start_date: input.start_date,
    p_end_date: input.end_date,
    p_display_name: input.display_name,
    p_date_precision: input.date_precision ?? "day",
    p_location: input.location ?? null,
    p_name_is_auto: input.name_is_auto ?? false,
    p_kind: input.kind ?? "trip",
    p_start_time: input.start_time ?? null,
    p_postcode: input.postcode ?? null,
  });

  if (error) throw error;
  return trip as Trip;
}

/** Builds the sample trip. Idempotent while one already exists. */
export async function createDemoTrip(
  supabase: SupabaseClient,
): Promise<Trip> {
  const { data, error } = await supabase.rpc("create_demo_trip");
  if (error) throw error;
  return data as Trip;
}

/** Builds the sample event (a barbecue). Idempotent per kind — independent of
 *  any sample trip the same user holds. See 0033. */
export async function createDemoEvent(
  supabase: SupabaseClient,
): Promise<Trip> {
  const { data, error } = await supabase.rpc("create_demo_event");
  if (error) throw error;
  return data as Trip;
}

export async function createDemoDinner(
  supabase: SupabaseClient,
): Promise<Trip> {
  const { data, error } = await supabase.rpc("create_demo_dinner");
  if (error) throw error;
  return data as Trip;
}

export async function createDinner(
  supabase: SupabaseClient,
  input: {
    idea: string;
    venue: string;
    start_date?: string | null;
    start_time?: string | null;
    max_headcount?: number | null;
    venue_notes?: string | null;
    oven_count?: number | null;
    display_name?: string | null;
  },
): Promise<Trip> {
  const { data, error } = await supabase.rpc("create_dinner", {
    p_idea: input.idea,
    p_venue: input.venue,
    p_start_date: input.start_date ?? null,
    p_start_time: input.start_time ?? null,
    p_max_headcount: input.max_headcount ?? null,
    p_venue_notes: input.venue_notes ?? null,
    p_oven_count: input.oven_count ?? 2,
    p_display_name: input.display_name ?? null,
  });
  if (error) throw error;
  return data as Trip;
}

export async function addItem(
  supabase: SupabaseClient,
  input: {
    list_id: string;
    name: string;
    category: string | null;
    quantity_needed: number;
    notes: string | null;
    /** True when the item is being assigned to someone at add time — the
     * typed quantity becomes that person's own claim, not a stated group
     * target, so quantity_needed must stay unset. See AGENTS.md. */
    unset_quantity?: boolean;
    course?: string | null;
    contains_text?: string | null;
    arrival_state?: string | null;
    dietary_tags?: string[] | null;
  },
): Promise<ItemWithClaims> {
  // Same RPC workaround as createTrip — see comment there.
  const { data: item, error } = await supabase.rpc("add_item_to_list", {
    p_list_id: input.list_id,
    p_name: input.name,
    p_category: input.category,
    p_quantity_needed: input.quantity_needed,
    p_notes: input.notes,
    p_unset_quantity: input.unset_quantity ?? false,
    ...(input.course !== undefined ? { p_course: input.course } : {}),
    ...(input.contains_text !== undefined ? { p_contains_text: input.contains_text } : {}),
    ...(input.arrival_state !== undefined ? { p_arrival_state: input.arrival_state } : {}),
    ...(input.dietary_tags !== undefined ? { p_dietary_tags: input.dietary_tags } : {}),
  });

  if (error) throw error;
  return { ...(item as ItemWithClaims), claims: [] };
}

export async function addTripMember(
  supabase: SupabaseClient,
  tripId: string,
  displayName: string,
  isDependent = false,
  email: string | null = null,
): Promise<TripMember> {
  // Same RPC workaround as createTrip — see comment there. email mints an
  // invite_token/invited_email on the same insert (0097) — silently dropped
  // server-side for a dependent, or when the account's invite send rate
  // limit is hit; either way the member is still created (see add_trip_member's
  // own comment for why a throttled send must never block the add).
  const { data: member, error } = await supabase.rpc("add_trip_member", {
    p_trip_id: tripId,
    p_display_name: displayName,
    p_is_dependent: isDependent,
    p_email: email,
  });

  if (error) throw error;
  return member as TripMember;
}

export async function removeTripMember(
  supabase: SupabaseClient,
  memberId: string,
): Promise<void> {
  const { error } = await supabase.rpc("remove_trip_member", {
    p_member_id: memberId,
  });
  if (error) throw error;
}

export interface MemberRemovalPreview {
  personalListName: string | null;
  personalListItemCount: number;
}

// A personal list is invisible trip-wide (0070), so the trip owner removing
// someone else can't otherwise see it exists — this narrowly discloses just
// the fact and item count to whoever is actually authorized to trigger the
// removal (self, or the owner), for the confirmation dialog's warning.
export async function getMemberRemovalPreview(
  supabase: SupabaseClient,
  memberId: string,
): Promise<MemberRemovalPreview> {
  const { data, error } = await supabase.rpc("member_removal_preview", {
    p_member_id: memberId,
  });
  if (error) throw error;
  return {
    personalListName: data?.personal_list_name ?? null,
    personalListItemCount: data?.personal_list_item_count ?? 0,
  };
}

export async function rotateShareToken(
  supabase: SupabaseClient,
  tripId: string,
): Promise<void> {
  const { error } = await supabase.rpc("rotate_share_token", {
    p_trip_id: tripId,
  });
  if (error) throw error;
}

export async function rotateDebriefToken(
  supabase: SupabaseClient,
  tripId: string,
): Promise<void> {
  const { error } = await supabase.rpc("rotate_debrief_token", {
    p_trip_id: tripId,
  });
  if (error) throw error;
}

export async function claimItem(
  supabase: SupabaseClient,
  itemId: string,
  quantity: number,
  kind: "assigned" | "offer",
  /** Omit to claim for yourself; pass another member's id to assign it to them. */
  memberId?: string | null,
): Promise<{ claimId: string }> {
  const { data, error } = await supabase.rpc("claim_item", {
    p_item_id: itemId,
    p_quantity: quantity,
    p_kind: kind,
    p_member_id: memberId ?? null,
  });
  if (error) throw error;
  return { claimId: (data as { claim: { id: string } }).claim.id };
}

export async function unclaimItem(
  supabase: SupabaseClient,
  claimId: string,
): Promise<void> {
  const { error } = await supabase.rpc("unclaim_item", { p_claim_id: claimId });
  if (error) throw error;
}

export async function setItemStatus(
  supabase: SupabaseClient,
  itemId: string,
  status: Item["status"],
): Promise<void> {
  const { error } = await supabase.rpc("set_item_status", {
    p_item_id: itemId,
    p_status: status,
  });
  if (error) throw error;
}

export async function setChargeState(
  supabase: SupabaseClient,
  itemId: string,
  state: Item["charge_state"],
): Promise<void> {
  const { error } = await supabase.rpc("set_charge_state", {
    p_item_id: itemId,
    p_state: state,
  });
  if (error) throw error;
}

export async function setPackLast(
  supabase: SupabaseClient,
  itemId: string,
  value: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_pack_last", {
    p_item_id: itemId,
    p_value: value,
  });
  if (error) throw error;
}

/** Still needs buying — orthogonal to `status` (0098/D1). */
export async function setItemToBuy(
  supabase: SupabaseClient,
  itemId: string,
  value: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_item_to_buy", {
    p_item_id: itemId,
    p_value: value,
  });
  if (error) throw error;
}

/**
 * Which dietary attributes this (food) item satisfies/avoids — a full
 * replace, not the person-level `add_dietary_tag`/`delete_dietary_tag` RPCs
 * (those are a trip member's own free-text needs). See migration 0102.
 */
export async function setItemDietaryTags(
  supabase: SupabaseClient,
  itemId: string,
  tags: string[],
): Promise<void> {
  const { error } = await supabase.rpc("set_item_dietary_tags", {
    p_item_id: itemId,
    p_tags: tags,
  });
  if (error) throw error;
}

export async function setItemGear(
  supabase: SupabaseClient,
  itemId: string,
  value: boolean,
): Promise<Item> {
  const { data, error } = await supabase.rpc("set_item_gear", {
    p_item_id: itemId,
    p_value: value,
  });
  if (error) throw error;
  return data as Item;
}

/**
 * A one-off photo of this exact item — independent of the gear-photo
 * feature (person_gear-backed, gated on is_gear). Any list writer may set
 * or clear it, not just the item's own claimant. See migration 0111.
 */
export async function setItemPhoto(
  supabase: SupabaseClient,
  itemId: string,
  photoPath: string | null,
  photoUrl: string | null,
): Promise<Item> {
  const { data, error } = await supabase.rpc("set_item_photo", {
    p_item_id: itemId,
    p_photo_path: photoPath,
    p_photo_url: photoUrl,
  });
  if (error) throw error;
  return data as Item;
}

/** What this trip's crew usually brings that isn't already on a list here. */
export async function suggestGearForTrip(
  supabase: SupabaseClient,
  tripId: string,
): Promise<GearSuggestion[]> {
  const { data, error } = await supabase.rpc("suggest_gear_for_trip", {
    p_trip_id: tripId,
  });
  if (error) throw error;
  return (data ?? []) as GearSuggestion[];
}

/** Accepts one gear suggestion: finds/creates the item and claims it for that member. */
export async function acceptGearSuggestion(
  supabase: SupabaseClient,
  tripId: string,
  personGearId: string,
  tripMemberId: string,
  listId: string,
): Promise<void> {
  const { error } = await supabase.rpc("accept_gear_suggestion", {
    p_trip_id: tripId,
    p_person_gear_id: personGearId,
    p_trip_member_id: tripMemberId,
    p_list_id: listId,
  });
  if (error) throw error;
}

export interface ImportRow {
  name: string;
  category?: string | null;
  notes?: string | null;
  status?: Item["status"];
  pack_last?: boolean;
  quantity?: number;
  to_buy?: boolean;
}

/** Writes a whole pasted list in one round trip. Returns how many landed. */
export async function importItems(
  supabase: SupabaseClient,
  listId: string,
  rows: ImportRow[],
): Promise<number> {
  const { data, error } = await supabase.rpc("import_items", {
    p_list_id: listId,
    p_rows: rows,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

export async function moveItem(
  supabase: SupabaseClient,
  itemId: string,
  direction: "up" | "down",
): Promise<void> {
  const { error } = await supabase.rpc("move_item", {
    p_item_id: itemId,
    p_direction: direction,
  });
  if (error) throw error;
}

export async function setItemFor(
  supabase: SupabaseClient,
  itemId: string,
  memberId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc("set_item_for", {
    p_item_id: itemId,
    p_member_id: memberId,
  });
  if (error) throw error;
}

export async function setMemberColor(
  supabase: SupabaseClient,
  memberId: string,
  color: string | null,
): Promise<void> {
  const { error } = await supabase.rpc("set_member_color", {
    p_member_id: memberId,
    p_color: color,
  });
  if (error) throw error;
}

export async function setMemberDependent(
  supabase: SupabaseClient,
  memberId: string,
  isDependent: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_member_dependent", {
    p_member_id: memberId,
    p_is_dependent: isDependent,
  });
  if (error) throw error;
}

export async function setMemberAnonymizeName(
  supabase: SupabaseClient,
  memberId: string,
  anonymize: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_member_anonymize_name", {
    p_member_id: memberId,
    p_anonymize: anonymize,
  });
  if (error) throw error;
}

export async function setMemberDisplayName(
  supabase: SupabaseClient,
  memberId: string,
  name: string,
): Promise<void> {
  const { error } = await supabase.rpc("set_member_display_name", {
    p_member_id: memberId,
    p_name: name,
  });
  if (error) throw error;
}

export type BulkAction =
  | "status"
  | "to_buy"
  | "category"
  | "pack_last"
  | "charge"
  | "for_member"
  | "delete";

export async function bulkUpdateItems(
  supabase: SupabaseClient,
  itemIds: string[],
  action: BulkAction,
  value: string | null,
): Promise<number> {
  const { data, error } = await supabase.rpc("bulk_update_items", {
    p_item_ids: itemIds,
    p_action: action,
    p_value: value,
  });
  if (error) throw error;
  return (data as number) ?? 0;
}

export async function createList(
  supabase: SupabaseClient,
  tripId: string,
  name: string,
  kind: List["kind"] = "custom",
  subgroupId: string | null = null,
  personal = false,
): Promise<List> {
  const { data, error } = await supabase.rpc("create_list", {
    p_trip_id: tripId,
    p_name: name,
    p_kind: kind,
    p_subgroup_id: subgroupId,
    p_personal: personal,
  });
  if (error) throw error;
  return data as List;
}

/**
 * Move a list between the three scopes. Scope is the thing people get wrong
 * first, so it has to be changeable after the fact.
 */
export async function setListScope(
  supabase: SupabaseClient,
  listId: string,
  scope: "everyone" | "household" | "personal",
  subgroupId: string | null = null,
): Promise<List> {
  const { data, error } = await supabase.rpc("set_list_scope", {
    p_list_id: listId,
    p_scope: scope,
    p_subgroup_id: subgroupId,
  });
  if (error) throw error;
  return data as List;
}

/** Rename a list (0107) — mirrors set_list_scope's shape exactly. */
export async function setListName(
  supabase: SupabaseClient,
  listId: string,
  name: string,
): Promise<List> {
  const { data, error } = await supabase.rpc("set_list_name", {
    p_list_id: listId,
    p_name: name,
  });
  if (error) throw error;
  return data as List;
}

export async function deleteList(
  supabase: SupabaseClient,
  listId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_list", { p_list_id: listId });
  if (error) throw error;
}

export async function updateItem(
  supabase: SupabaseClient,
  input: {
    item_id: string;
    name: string;
    category: string | null;
    /** Null explicitly unsets quantity_needed ("not sure how many") — not
     * "leave unchanged", which every caller gets by passing the item's own
     * current value (numeric or null) straight back. */
    quantity_needed: number | null;
    notes: string | null;
    /** Omit to leave unchanged; pass "" to clear, or a name to set it. */
    borrowed_from?: string | null;
    course?: string | null;
    contains_text?: string | null;
    arrival_state?: string | null;
  },
): Promise<Item> {
  const { data, error } = await supabase.rpc("update_item", {
    p_item_id: input.item_id,
    p_name: input.name,
    p_category: input.category,
    p_quantity_needed: input.quantity_needed,
    p_notes: input.notes,
    p_unset_quantity: input.quantity_needed === null,
    ...(input.borrowed_from !== undefined
      ? { p_borrowed_from: input.borrowed_from }
      : {}),
    ...(input.course !== undefined ? { p_course: input.course } : {}),
    ...(input.contains_text !== undefined ? { p_contains_text: input.contains_text } : {}),
    ...(input.arrival_state !== undefined ? { p_arrival_state: input.arrival_state } : {}),
  });
  if (error) throw error;
  // Migration 0075: every Tier-1 RPC returns its full affected set now, so
  // this is `{ item }` rather than a bare `items` row.
  return (data as { item: Item }).item;
}

/**
 * Applies a signed delta to `quantity_needed` — the stepper's own "+1"/"-1",
 * never an absolute value (migration 0109, see the migration's own header
 * for the concurrency bug this closes). `update_item` stays absolute-value
 * for every caller that legitimately means "set it to exactly this".
 */
export async function adjustItemQuantityNeeded(
  supabase: SupabaseClient,
  itemId: string,
  delta: number,
): Promise<Item> {
  const { data, error } = await supabase.rpc("adjust_item_quantity_needed", {
    p_item_id: itemId,
    p_delta: delta,
  });
  if (error) throw error;
  return (data as { item: Item }).item;
}

export async function getItem(
  supabase: SupabaseClient,
  itemId: string,
): Promise<Item | null> {
  const { data, error } = await supabase
    .from("items_visible")
    .select("*")
    .eq("id", itemId)
    .maybeSingle();
  if (error) throw error;
  return data as Item | null;
}

/** Like {@link getItem}, but with claims — needed to compute the quantity
 * floor (`itemProgress`'s `committed`) before shrinking `quantity_needed`. */
export async function getItemWithClaims(
  supabase: SupabaseClient,
  itemId: string,
): Promise<ItemWithClaims | null> {
  const { data, error } = await supabase
    .from("items_visible")
    .select(ITEMS_WITH_CLAIMS_SELECT)
    .eq("id", itemId)
    .maybeSingle();
  if (error) throw error;
  return data ? toItemWithClaims(data as unknown as Record<string, unknown>) : null;
}

export async function deleteItem(
  supabase: SupabaseClient,
  itemId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_item", { p_item_id: itemId });
  if (error) throw error;
}

export async function addMeal(
  supabase: SupabaseClient,
  input: {
    trip_id: string;
    day: string | null;
    slot: Meal["slot"];
    name: string;
    assigned_to: string | null;
    notes: string | null;
    venue_postcode?: string | null;
  },
): Promise<Meal> {
  const { data, error } = await supabase.rpc("add_meal", {
    p_trip_id: input.trip_id,
    p_day: input.day,
    p_slot: input.slot,
    p_name: input.name,
    p_assigned_to: input.assigned_to,
    p_notes: input.notes,
    p_venue_postcode: input.venue_postcode ?? null,
  });
  if (error) throw error;
  return data as Meal;
}

export async function deleteMeal(
  supabase: SupabaseClient,
  mealId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_meal", { p_meal_id: mealId });
  if (error) throw error;
}

export async function addDietaryTag(
  supabase: SupabaseClient,
  tripMemberId: string,
  tag: string,
): Promise<DietaryTag> {
  const { data, error } = await supabase.rpc("add_dietary_tag", {
    p_trip_member_id: tripMemberId,
    p_tag: tag,
  });
  if (error) throw error;
  return data as DietaryTag;
}

export async function deleteDietaryTag(
  supabase: SupabaseClient,
  tagId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_dietary_tag", { p_tag_id: tagId });
  if (error) throw error;
}

export async function createSubgroup(
  supabase: SupabaseClient,
  tripId: string,
  name: string,
): Promise<TripSubgroup> {
  const { data, error } = await supabase.rpc("create_subgroup", {
    p_trip_id: tripId,
    p_name: name,
  });
  if (error) throw error;
  return data as TripSubgroup;
}

export async function assignMemberSubgroup(
  supabase: SupabaseClient,
  memberId: string,
  subgroupId: string | null,
): Promise<TripMember> {
  const { data, error } = await supabase.rpc("assign_member_subgroup", {
    p_member_id: memberId,
    p_subgroup_id: subgroupId,
  });
  if (error) throw error;
  return data as TripMember;
}

export async function deleteSubgroup(
  supabase: SupabaseClient,
  subgroupId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_subgroup", {
    p_subgroup_id: subgroupId,
  });
  if (error) throw error;
}

/**
 * Every template this user can start a list from, split by where it came
 * from. RLS returns three kinds of row in one query (yours, null-owner
 * starters, and anyone's `visibility = 'public'` published templates — see
 * 0044) — they're separated here rather than in the page because "did I
 * make this?" is a fact about the data, not a rendering choice.
 *
 * `currentUserId` is required (not read from the client's own session)
 * because once public templates are visible, "mine" must mean "owned by
 * me" — not merely "has an owner" — or every other person's published
 * template would land in your own bucket.
 *
 * `kind` scopes the starter set: a picnic shouldn't be offered a camping list,
 * nor a camping trip a kids'-party one. A template with `applies_to = null`
 * fits both (see 0030). Your own saved templates aren't scoped — they're yours.
 */
export async function getTemplates(
  supabase: SupabaseClient,
  kind: TripKind = "trip",
  currentUserId?: string,
): Promise<{
  starter: ListTemplate[];
  mine: ListTemplate[];
  shared: ListTemplate[];
}> {
  const { data, error } = await supabase
    .from("list_templates")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const all = (data ?? []) as ListTemplate[];
  return {
    // Seeded in one transaction, so created_at can't order them — name can,
    // and it keeps the row you clicked yesterday where you left it.
    starter: all
      .filter(
        (t) =>
          t.owner_user_id === null &&
          (t.applies_to === null || t.applies_to === kind),
      )
      .sort((a, b) => a.name.localeCompare(b.name)),
    mine: all.filter((t) => t.owner_user_id === currentUserId),
    shared: all.filter(
      (t) =>
        t.owner_user_id !== null &&
        t.owner_user_id !== currentUserId &&
        t.visibility === "public",
    ),
  };
}

export async function publishListAsTemplate(
  supabase: SupabaseClient,
  listId: string,
  name: string,
  description: string | null,
): Promise<ListTemplate> {
  const { data, error } = await supabase.rpc("publish_list_as_template", {
    p_list_id: listId,
    p_name: name,
    p_description: description,
  });
  if (error) throw error;
  return data as ListTemplate;
}

export async function saveListAsTemplate(
  supabase: SupabaseClient,
  listId: string,
  name: string,
  description: string | null,
): Promise<ListTemplate> {
  const { data, error } = await supabase.rpc("save_list_as_template", {
    p_list_id: listId,
    p_name: name,
    p_description: description,
  });
  if (error) throw error;
  return data as ListTemplate;
}

/**
 * Appends a template's items to a list that already exists — see 0021.
 * An item whose name already matches one on the list (case/whitespace
 * insensitive) isn't duplicated — its quantity_needed is topped up instead,
 * see 0026.
 */
export async function applyTemplateToList(
  supabase: SupabaseClient,
  listId: string,
  templateId: string,
  itemIds?: string[],
): Promise<{ added: number; merged: number }> {
  const { data, error } = await supabase.rpc("apply_template_to_list", {
    p_list_id: listId,
    p_template_id: templateId,
    // null = every item, so an omitted/empty selection keeps the old behaviour.
    p_item_ids: itemIds && itemIds.length > 0 ? itemIds : null,
  });
  if (error) throw error;
  const row = (data as { added: number; merged: number }[] | null)?.[0];
  return { added: row?.added ?? 0, merged: row?.merged ?? 0 };
}

/** A template's items in order, for previewing before applying it. */
export async function getTemplateItems(
  supabase: SupabaseClient,
  templateId: string,
): Promise<TemplateItem[]> {
  const { data, error } = await supabase
    .from("template_items")
    .select("*")
    .eq("template_id", templateId)
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data ?? []) as TemplateItem[];
}

export async function applyTemplateToTrip(
  supabase: SupabaseClient,
  tripId: string,
  templateId: string,
  listName: string | null,
  subgroupId: string | null = null,
  personal = false,
): Promise<List> {
  const { data, error } = await supabase.rpc("apply_template_to_trip", {
    p_trip_id: tripId,
    p_template_id: templateId,
    p_list_name: listName,
    p_subgroup_id: subgroupId,
    p_personal: personal,
  });
  if (error) throw error;
  return data as List;
}

export async function getTrip(
  supabase: SupabaseClient,
  tripId: string,
): Promise<Trip | null> {
  if (!isUuid(tripId)) return null;
  const { data, error } = await supabase
    .from("trips")
    .select("*")
    .eq("id", tripId)
    .maybeSingle();

  if (error) throw error;
  return data as Trip | null;
}

export async function getTripMembers(
  supabase: SupabaseClient,
  tripId: string,
): Promise<TripMember[]> {
  // Embeds through `trip_members_visible` (migration 0090), not the raw
  // `trip_members` table: that view masks a dependent's display_name down
  // to a first initial for anyone outside their own household, and (0097)
  // masks invited_email to null for anyone but the account that entered it,
  // alongside an unmasked invite_pending boolean everyone can see. Aliased
  // back to `trip_members` so nothing downstream needs to change.
  const { data, error } = await supabase
    .from("trip_members_visible")
    .select("*")
    .eq("trip_id", tripId)
    .order("joined_at");

  if (error) throw error;
  return (data ?? []) as TripMember[];
}

export async function getTripSubgroups(
  supabase: SupabaseClient,
  tripId: string,
): Promise<TripSubgroup[]> {
  const { data, error } = await supabase
    .from("trip_subgroups")
    .select("*")
    .eq("trip_id", tripId);

  if (error) throw error;
  return (data ?? []) as TripSubgroup[];
}

export async function getTripLists(
  supabase: SupabaseClient,
  tripId: string,
): Promise<ListWithItems[]> {
  const { data, error } = await supabase
    .from("lists")
    .select(`*, ${ITEMS_VISIBLE_EMBED}`)
    .eq("trip_id", tripId)
    .order("sort_order");

  if (error) throw error;
  return (data ?? []).map((list) => ({
    ...(list as unknown as ListWithItems),
    items: ((list.items as Record<string, unknown>[]) ?? [])
      .map(toItemWithClaims)
      .sort(byName),
  }));
}

export async function getList(
  supabase: SupabaseClient,
  tripId: string,
  listId: string,
): Promise<ListWithItems | null> {
  const { data, error } = await supabase
    .from("lists")
    .select(`*, ${ITEMS_VISIBLE_EMBED}`)
    .eq("trip_id", tripId)
    .eq("id", listId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    ...(data as unknown as ListWithItems),
    items: ((data.items as Record<string, unknown>[]) ?? [])
      .map(toItemWithClaims)
      .sort(byName),
  };
}

export async function getTripMeals(
  supabase: SupabaseClient,
  tripId: string,
): Promise<Meal[]> {
  const { data, error } = await supabase
    .from("meals")
    .select("*")
    .eq("trip_id", tripId)
    .order("day");

  if (error) throw error;
  return (data ?? []) as Meal[];
}

/**
 * Distinct categories already in use anywhere in the trip. Drawn trip-wide
 * rather than per-list so a new list inherits the vocabulary the group has
 * already settled on instead of starting from scratch.
 *
 * Deduped case/whitespace-insensitively — "Toiletries" and "toiletries "
 * collapse to one entry — with the most-frequent exact casing winning as
 * the canonical form (ties broken by earliest-seen). This must match the
 * `resolve_category_casing` rule in the database (see migration 0047),
 * which normalizes new writes to the same canonical casing — otherwise a
 * chip's "active" highlight could disagree with what's actually stored.
 */
export async function getTripCategories(
  supabase: SupabaseClient,
  tripId: string,
): Promise<string[]> {
  const { data, error } = await supabase
    .from("items_visible")
    .select("category, lists!inner(trip_id)")
    .eq("lists.trip_id", tripId)
    .not("category", "is", null);

  if (error) throw error;

  const counts = new Map<string, Map<string, number>>();
  for (const row of data ?? []) {
    const category = (row.category as string | null)?.trim();
    if (!category) continue;
    const key = category.toLowerCase();
    const byCasing = counts.get(key) ?? new Map<string, number>();
    byCasing.set(category, (byCasing.get(category) ?? 0) + 1);
    counts.set(key, byCasing);
  }

  const canonical = [...counts.values()].map((byCasing) => {
    let best: string | null = null;
    let bestCount = -1;
    for (const [casing, count] of byCasing) {
      if (count > bestCount) {
        best = casing;
        bestCount = count;
      }
    }
    return best as string;
  });

  return canonical.sort((a, b) => a.localeCompare(b));
}

// --- Joining, offers, meals↔shopping, next-time, returns, cloning ----------
// All writes below are RPCs for the same reason as createTrip — see the
// comment there.

export async function deleteTrip(
  supabase: SupabaseClient,
  tripId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_trip", { p_trip_id: tripId });
  if (error) throw error;
}

export async function updateTrip(
  supabase: SupabaseClient,
  input: {
    trip_id: string;
    name: string;
    type: string | null;
    start_date: string | null;
    end_date: string | null;
    date_precision?: DatePrecision;
    location?: string | null;
    name_is_auto?: boolean;
    kind?: TripKind;
    start_time?: string | null;
    postcode?: string | null;
  },
): Promise<Trip> {
  const { data, error } = await supabase.rpc("update_trip", {
    p_trip_id: input.trip_id,
    p_name: input.name,
    p_type: input.type,
    p_start_date: input.start_date,
    p_end_date: input.end_date,
    p_date_precision: input.date_precision ?? "day",
    p_location: input.location ?? null,
    p_name_is_auto: input.name_is_auto ?? false,
    p_kind: input.kind ?? "trip",
    p_start_time: input.start_time ?? null,
    p_postcode: input.postcode ?? null,
  });
  if (error) throw error;
  return data as Trip;
}

export async function acceptOffer(
  supabase: SupabaseClient,
  claimId: string,
): Promise<void> {
  const { error } = await supabase.rpc("accept_offer", {
    p_claim_id: claimId,
  });
  if (error) throw error;
}

/**
 * Converts an existing claim between "I'll bring it" (assigned) and "I have
 * a spare" (offer) — never a second, separate claim row, since `claim_item`
 * calling itself again with the other kind would create one (kind is part
 * of item_claims' uniqueness key). See migration 0110.
 */
export async function convertClaimKind(
  supabase: SupabaseClient,
  claimId: string,
): Promise<void> {
  const { error } = await supabase.rpc("convert_claim_kind", {
    p_claim_id: claimId,
  });
  if (error) throw error;
}

/**
 * Confirms a `clone_trip`-carried provisional claim ("you brought this last
 * time, still bringing it?"), turning it into an ordinary commitment — see
 * migration 0114/0115. Withdrawing one instead is just `unclaimItem`; it's
 * still a real claim row.
 */
export async function confirmProvisionalClaim(
  supabase: SupabaseClient,
  claimId: string,
): Promise<void> {
  const { error } = await supabase.rpc("confirm_provisional_claim", {
    p_claim_id: claimId,
  });
  if (error) throw error;
}

export async function setClaimQuantity(
  supabase: SupabaseClient,
  claimId: string,
  quantity: number,
): Promise<ItemClaim> {
  const { data, error } = await supabase.rpc("set_claim_quantity", {
    p_claim_id: claimId,
    p_quantity: quantity,
  });
  if (error) throw error;
  return data as ItemClaim;
}

export async function setClaimReturned(
  supabase: SupabaseClient,
  claimId: string,
  returned: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_claim_returned", {
    p_claim_id: claimId,
    p_returned: returned,
  });
  if (error) throw error;
}

/** Gear borrowed from someone outside the trip (0088) — mirrors setClaimReturned's shape. */
export async function setItemBorrowedReturned(
  supabase: SupabaseClient,
  itemId: string,
  returned: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_item_borrowed_returned", {
    p_item_id: itemId,
    p_returned: returned,
  });
  if (error) throw error;
}

/** Any trip member may feature (or clear) a next-time note on the debrief card. See 0056. */
export async function setDebriefNote(
  supabase: SupabaseClient,
  tripId: string,
  noteId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc("set_debrief_note", {
    p_trip_id: tripId,
    p_note_id: noteId,
  });
  if (error) throw error;
}

/**
 * One item as an anonymous invitee may see it (`preview_trip_by_token`/
 * `resolve_member_invite_token`, migration 0113) — deliberately narrower
 * than `ItemWithClaims`: no claimant identities, and `status` is always
 * already masked server-side (packed → claimed, since an anonymous viewer
 * is never a claimant — see AGENTS.md's "Packed status is masked per
 * viewer"). `has_gap` is likewise derived from that masked status on the
 * server, not recomputed client-side, so this preview can never combine
 * `needed`/`committed` in a way that leaks the real packed state.
 */
export interface TripPreviewItem {
  id: string;
  name: string;
  category: string | null;
  needed: number | null;
  committed: number;
  status: string;
  has_gap: boolean;
}

export interface TripPreview {
  id: string;
  name: string;
  type: string | null;
  kind: TripKind;
  location: string | null;
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  date_precision: DatePrecision;
  members: {
    id: string;
    display_name: string;
    linked: boolean;
    is_dependent: boolean;
    subgroup_name: string | null;
    avatar_color: string | null;
  }[];
  lists: {
    id: string;
    name: string;
    gap_count: number;
    items: TripPreviewItem[];
  }[];
}

export async function previewTripByToken(
  supabase: SupabaseClient,
  token: string,
): Promise<TripPreview | null> {
  if (!isUuid(token)) return null;
  const { data, error } = await supabase.rpc("preview_trip_by_token", {
    p_token: token,
  });
  if (error) throw error;
  return (data as TripPreview | null) ?? null;
}

/**
 * What a per-member invite link (0097/0099) resolves to — the same
 * TripPreview shape the share link uses, plus which member the token
 * points at. Its own independent RPC rather than a widened
 * preview_trip_by_token, matching preview_by_invite_code's precedent of one
 * narrow function per anon-reachable capability token (see AGENTS.md).
 * Deliberately doesn't carry the trip's share_token forward — same
 * "holding a narrower capability must never quietly become holding a
 * broader one" reasoning as the invite-code door.
 */
export interface MemberInviteResolution {
  preview: TripPreview;
  preselectMemberId: string;
  preselectName: string;
  /** The token's own member row already has an account linked — a stale or reused link. */
  alreadyJoined: boolean;
}

export async function resolveMemberInviteToken(
  supabase: SupabaseClient,
  token: string,
): Promise<MemberInviteResolution | null> {
  if (!isUuid(token)) return null;
  const { data, error } = await supabase.rpc("resolve_member_invite_token", {
    p_token: token,
  });
  if (error) throw error;
  if (!data) return null;
  const row = data as TripPreview & {
    preselect_member_id: string;
    preselect_name: string;
    already_joined: boolean;
  };
  return {
    preview: {
      id: row.id,
      name: row.name,
      type: row.type,
      kind: row.kind,
      location: row.location,
      start_date: row.start_date,
      end_date: row.end_date,
      start_time: row.start_time,
      date_precision: row.date_precision,
      members: row.members,
      lists: row.lists,
    },
    preselectMemberId: row.preselect_member_id,
    preselectName: row.preselect_name,
    alreadyJoined: row.already_joined,
  };
}

/**
 * What someone holding only a short invite code may see before signing in —
 * a name and some dates, and nothing about anyone. Deliberately far narrower
 * than TripPreview, the same way TemplatePreview is narrower than
 * ListTemplate: a 5-character code is guessable in a way a share token isn't,
 * so the restriction is enforced by the type rather than left to whoever
 * writes the next page.
 *
 * preview_by_invite_code also returns `postcode` — for a trusted server-side
 * caller to look up a forecast, never to forward to the browser. It is
 * dropped here, at the boundary, so it cannot be forwarded by accident.
 */
export interface InviteCodePreview {
  name: string;
  start_date: string | null;
  end_date: string | null;
  date_precision: DatePrecision;
}

export async function previewTripByCode(
  supabase: SupabaseClient,
  code: string,
): Promise<InviteCodePreview | null> {
  const { data, error } = await supabase.rpc("preview_by_invite_code", {
    p_code: code,
  });
  if (error) throw error;
  if (!data) return null;
  const row = data as InviteCodePreview & { postcode?: string | null };
  return {
    name: row.name,
    start_date: row.start_date,
    end_date: row.end_date,
    date_precision: row.date_precision,
  };
}

/**
 * The authenticated, rate-limited half of the code flow (0074, extended in
 * 0086). It answers with a status rather than throwing, because a wrong code
 * has to commit its failed-attempt increment — a raising resolver would roll
 * the count back with the transaction and could never throttle anything.
 *
 * `preview` is the same shape previewTripByToken returns, resolved inside the
 * RPC so the code flow can render the identical JoinCard: the trip's share
 * token stays in the database, and holding a code never quietly becomes
 * holding the link. Null when `already_member` — that caller is redirected
 * straight through and never sees a card.
 */
export type InviteCodeResolution =
  | { status: "throttled" }
  | { status: "not_found" }
  | {
      status: "found";
      trip_id: string;
      name: string;
      already_member: boolean;
      preview: TripPreview | null;
    };

export async function resolveInviteCode(
  supabase: SupabaseClient,
  code: string,
): Promise<InviteCodeResolution> {
  const { data, error } = await supabase.rpc("resolve_invite_code", {
    p_code: code,
  });
  if (error) throw error;
  return data as InviteCodeResolution;
}

export async function joinTripViaCode(
  supabase: SupabaseClient,
  code: string,
  input: { memberId?: string; displayName?: string },
): Promise<TripMember> {
  const { data, error } = await supabase.rpc("join_trip_via_code", {
    p_code: code,
    p_member_id: input.memberId ?? null,
    p_display_name: input.displayName ?? null,
  });
  if (error) throw error;
  return data as TripMember;
}

/** Idempotent — an existing code comes back unchanged. Any trip member. */
export async function mintInviteCode(
  supabase: SupabaseClient,
  tripId: string,
): Promise<string> {
  const { data, error } = await supabase.rpc("mint_invite_code", {
    p_trip_id: tripId,
  });
  if (error) throw error;
  return (data as { invite_code: string }).invite_code;
}

/**
 * The code a trip's invite row should show, minting one the first time
 * anybody looks. A page render doing a write is unusual here and worth
 * naming: the alternative is a "get a code" button, which asks someone to
 * make a decision ("do I want a code?") before they can see the thing that
 * would answer it. Minting is idempotent and permanent, so the write happens
 * at most once per trip and changes nothing anyone can observe except that a
 * code now exists.
 *
 * Returns the RPC's own answer rather than re-reading trip.invite_code —
 * getTripBundle is cache()-wrapped and was fetched before this ran, so the
 * cached trip row still says null on the visit that mints. A failure is
 * swallowed to null: no invite row is much better than no page.
 */
export async function ensureInviteCode(
  supabase: SupabaseClient,
  trip: Trip,
): Promise<string | null> {
  if (trip.invite_code) return trip.invite_code;
  try {
    return await mintInviteCode(supabase, trip.id);
  } catch {
    return null;
  }
}

/**
 * Owner-only, and deliberately independent of rotateShareToken: the link and
 * the code are separate capability columns precisely so resetting one never
 * silently revokes the other (0074).
 */
export async function rotateInviteCode(
  supabase: SupabaseClient,
  tripId: string,
): Promise<void> {
  const { error } = await supabase.rpc("rotate_invite_code", {
    p_trip_id: tripId,
  });
  if (error) throw error;
}

/** Owner-only. Leaves the trip reachable by link, just not by code. */
export async function clearInviteCode(
  supabase: SupabaseClient,
  tripId: string,
): Promise<void> {
  const { error } = await supabase.rpc("clear_invite_code", {
    p_trip_id: tripId,
  });
  if (error) throw error;
}

/**
 * The anon-readable shape of a wrap-up debrief — stats computed once in SQL
 * (preview_trip_debrief, 0056) so the OG image route, which runs on an
 * unauthenticated client, and the debrief page never disagree on "87 items".
 * Null unless the trip has actually ended. household_count/gear_* are only
 * meaningful when is_group — a solo trip must never surface them.
 */
export interface TripDebriefPreview {
  id: string;
  name: string;
  kind: TripKind;
  location: string | null;
  start_date: string | null;
  end_date: string | null;
  date_precision: DatePrecision;
  item_count: number;
  is_group: boolean;
  household_count: number;
  gear_total_count: number;
  gear_returned_count: number;
  nights: number | null;
  featured_note: string | null;
}

export async function previewTripDebrief(
  supabase: SupabaseClient,
  token: string,
): Promise<TripDebriefPreview | null> {
  if (!isUuid(token)) return null;
  const { data, error } = await supabase.rpc("preview_trip_debrief", {
    p_token: token,
  });
  if (error) throw error;
  return (data as TripDebriefPreview | null) ?? null;
}

/**
 * The anon-readable shape of a web-published template — deliberately narrower
 * than ListTemplate so the field restriction (no owner, no source list, no
 * errata, no location) is enforced by the type, not just convention. See 0055.
 */
export interface TemplatePreview {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  fork_count: number;
  trip_headcount: number | null;
  trip_nights: number | null;
  trip_season: "winter" | "spring" | "summer" | "autumn" | null;
  published_at: string | null;
  published_to_web_at: string;
  items: Pick<
    TemplateItem,
    "id" | "name" | "category" | "quantity_needed" | "notes" | "pack_last" | "sort_order"
  >[];
}

/** Owner-only: put an in-app-public template on the open web. See 0055. */
export async function publishTemplateToWeb(
  supabase: SupabaseClient,
  templateId: string,
): Promise<ListTemplate> {
  const { data, error } = await supabase.rpc("publish_template_to_web", {
    p_template_id: templateId,
  });
  if (error) throw error;
  return data as ListTemplate;
}

export async function previewTemplateBySlug(
  supabase: SupabaseClient,
  slug: string,
): Promise<TemplatePreview | null> {
  const { data, error } = await supabase.rpc("preview_template_by_slug", {
    p_slug: slug,
  });
  if (error) throw error;
  return (data as TemplatePreview | null) ?? null;
}

export async function listWebPublishedTemplateSlugs(
  supabase: SupabaseClient,
): Promise<{ slug: string; published_to_web_at: string }[]> {
  const { data, error } = await supabase.rpc(
    "list_web_published_template_slugs",
  );
  if (error) throw error;
  return (data ?? []) as { slug: string; published_to_web_at: string }[];
}

export async function joinTripViaToken(
  supabase: SupabaseClient,
  token: string,
  input: { memberId?: string; displayName?: string },
): Promise<TripMember> {
  const { data, error } = await supabase.rpc("join_trip_via_token", {
    p_token: token,
    p_member_id: input.memberId ?? null,
    p_display_name: input.displayName ?? null,
  });
  if (error) throw error;
  return data as TripMember;
}

/**
 * The third join door — a per-member invite link (0099). Mirrors
 * joinTripViaCode's shape exactly: its own narrow RPC resolves the trip
 * (here, through trip_members.invite_token instead of trips.invite_code)
 * before funnelling into the same join_trip_member_internal body every
 * door uses.
 */
export async function joinTripViaMemberToken(
  supabase: SupabaseClient,
  token: string,
  input: { memberId?: string; displayName?: string },
): Promise<TripMember> {
  const { data, error } = await supabase.rpc("join_trip_via_member_token", {
    p_token: token,
    p_member_id: input.memberId ?? null,
    p_display_name: input.displayName ?? null,
  });
  if (error) throw error;
  return data as TripMember;
}

export async function updateMeal(
  supabase: SupabaseClient,
  input: {
    meal_id: string;
    name: string;
    day: string | null;
    slot: Meal["slot"];
    assigned_to: string | null;
    notes: string | null;
    venue_postcode?: string | null;
  },
): Promise<Meal> {
  const { data, error } = await supabase.rpc("update_meal", {
    p_meal_id: input.meal_id,
    p_name: input.name,
    p_day: input.day,
    p_slot: input.slot,
    p_assigned_to: input.assigned_to,
    p_notes: input.notes,
    p_venue_postcode: input.venue_postcode ?? null,
  });
  if (error) throw error;
  return data as Meal;
}

export async function addMealIngredients(
  supabase: SupabaseClient,
  mealId: string,
  listId: string,
  names: string[],
): Promise<void> {
  const { error } = await supabase.rpc("add_meal_ingredients", {
    p_meal_id: mealId,
    p_list_id: listId,
    p_names: names,
  });
  if (error) throw error;
}

export async function getNextTimeNotes(
  supabase: SupabaseClient,
  tripId: string,
): Promise<NextTimeNote[]> {
  const { data, error } = await supabase
    .from("next_time_notes")
    .select("*")
    .eq("trip_id", tripId)
    .order("created_at");
  if (error) throw error;
  return (data ?? []) as NextTimeNote[];
}

export async function addNextTimeNote(
  supabase: SupabaseClient,
  tripId: string,
  note: string,
): Promise<NextTimeNote> {
  const { data, error } = await supabase.rpc("add_next_time_note", {
    p_trip_id: tripId,
    p_note: note,
  });
  if (error) throw error;
  return data as NextTimeNote;
}

export async function setNextTimeNoteDone(
  supabase: SupabaseClient,
  noteId: string,
  done: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_next_time_note_done", {
    p_note_id: noteId,
    p_done: done,
  });
  if (error) throw error;
}

export async function deleteNextTimeNote(
  supabase: SupabaseClient,
  noteId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_next_time_note", {
    p_note_id: noteId,
  });
  if (error) throw error;
}

export async function cloneTrip(
  supabase: SupabaseClient,
  tripId: string,
  input: {
    name: string;
    start_date: string | null;
    end_date: string | null;
    date_precision?: DatePrecision;
    location?: string | null;
    name_is_auto?: boolean;
  },
): Promise<Trip> {
  const { data, error } = await supabase.rpc("clone_trip", {
    p_trip_id: tripId,
    p_name: input.name,
    p_start_date: input.start_date,
    p_end_date: input.end_date,
    p_date_precision: input.date_precision ?? "day",
    p_location: input.location ?? null,
    p_name_is_auto: input.name_is_auto ?? false,
  });
  if (error) throw error;
  return data as Trip;
}

export async function updateDinnerDetails(
  supabase: SupabaseClient,
  input: {
    trip_id: string;
    idea?: string | null;
    venue?: string | null;
    venue_notes?: string | null;
    oven_count?: number | null;
    max_headcount?: number | null;
    unset_max?: boolean;
    start_date?: string | null;
    unset_date?: boolean;
    start_time?: string | null;
    unset_time?: boolean;
  },
): Promise<Trip> {
  const { data, error } = await supabase.rpc("update_dinner_details", {
    p_trip_id: input.trip_id,
    p_idea: input.idea ?? null,
    p_venue: input.venue ?? null,
    p_venue_notes: input.venue_notes ?? null,
    p_oven_count: input.oven_count ?? null,
    p_max_headcount: input.max_headcount ?? null,
    p_unset_max: input.unset_max ?? false,
    p_start_date: input.start_date ?? null,
    p_unset_date: input.unset_date ?? false,
    p_start_time: input.start_time ?? null,
    p_unset_time: input.unset_time ?? false,
  });
  if (error) throw error;
  return data as Trip;
}

export async function setMemberAttendance(
  supabase: SupabaseClient,
  memberId: string,
  attendance: "in" | "probably",
  extraAdults: number,
  extraKids: number,
): Promise<void> {
  const { error } = await supabase.rpc("set_member_attendance", {
    p_member_id: memberId,
    p_attendance: attendance,
    p_extra_adults: extraAdults,
    p_extra_kids: extraKids,
  });
  if (error) throw error;
}

export async function rsvpDinnerGuest(
  supabase: SupabaseClient,
  input: {
    share_token: string;
    secret: string;
    name: string;
    attendance: "in" | "probably";
    extra_adults: number;
    extra_kids: number;
    needs: string[];
  },
): Promise<{ member_id: string; trip_id: string; share_token: string }> {
  const { data, error } = await supabase.rpc("rsvp_dinner_guest", {
    p_share_token: input.share_token,
    p_secret: input.secret,
    p_name: input.name,
    p_attendance: input.attendance,
    p_extra_adults: input.extra_adults,
    p_extra_kids: input.extra_kids,
    p_needs: input.needs,
  });
  if (error) throw error;
  const row = data as {
    member_id?: string;
    trip_id?: string;
    share_token?: string;
    error?: string;
  } | null;
  // A full dinner returns the message so the attempt row can commit.
  // Raising here keeps the same text the guest form already shows.
  if (!row || row.error || !row.member_id || !row.trip_id || !row.share_token) {
    throw new Error(row?.error || "Couldn't save that");
  }
  return { member_id: row.member_id, trip_id: row.trip_id, share_token: row.share_token };
}

export async function deleteGuestRsvp(
  supabase: SupabaseClient,
  secret: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_guest_rsvp", { p_secret: secret });
  if (error) throw error;
}

export async function resolveGuestSecret(
  supabase: SupabaseClient,
  secret: string,
): Promise<{
  member_id: string;
  trip_id: string;
  share_token: string;
  dinner_name: string;
  display_name: string;
  attendance: "in" | "probably" | null;
  extra_adults: number;
  extra_kids: number;
  linked: boolean;
  needs: string[];
} | null> {
  const { data, error } = await supabase.rpc("resolve_guest_secret", { p_secret: secret });
  if (error) throw error;
  return (data as {
    member_id: string;
    trip_id: string;
    share_token: string;
    dinner_name: string;
    display_name: string;
    attendance: "in" | "probably" | null;
    extra_adults: number;
    extra_kids: number;
    linked: boolean;
    needs: string[];
  } | null) ?? null;
}

export async function dinnerPublicFacts(
  supabase: SupabaseClient,
  shareToken: string,
): Promise<{
  trip_id: string;
  name: string;
  idea: string | null;
  venue: string | null;
  start_date: string | null;
  max_headcount: number | null;
  confirmed: number;
  probable: number;
} | null> {
  const { data, error } = await supabase.rpc("dinner_public_facts", {
    p_share_token: shareToken,
  });
  if (error) return null;
  return data as {
    trip_id: string;
    name: string;
    idea: string | null;
    venue: string | null;
    start_date: string | null;
    max_headcount: number | null;
    confirmed: number;
    probable: number;
  } | null;
}

export async function adoptGuestRsvp(
  supabase: SupabaseClient,
  secret: string,
  shareToken: string,
): Promise<string | null> {
  const { data, error } = await supabase.rpc("adopt_guest_rsvp", {
    p_secret: secret,
    p_share_token: shareToken,
  });
  if (error) throw error;
  return (data as string | null) ?? null;
}

export async function takeDinnerRole(
  supabase: SupabaseClient,
  input: {
    trip_id: string;
    role_kind: "backstop" | "custom";
    course?: string | null;
    label?: string | null;
  },
): Promise<void> {
  const { error } = await supabase.rpc("take_dinner_role", {
    p_trip_id: input.trip_id,
    p_role_kind: input.role_kind,
    p_course: input.course ?? null,
    p_label: input.label ?? null,
  });
  if (error) throw error;
}

export async function dropDinnerRole(
  supabase: SupabaseClient,
  roleId: string,
): Promise<void> {
  const { error } = await supabase.rpc("drop_dinner_role", { p_role_id: roleId });
  if (error) throw error;
}

export async function setKeepDietaryNeeds(
  supabase: SupabaseClient,
  memberId: string,
  keep: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_keep_dietary_needs", {
    p_member_id: memberId,
    p_keep: keep,
  });
  if (error) throw error;
}

export async function copySavedDietaryNeeds(
  supabase: SupabaseClient,
  memberId: string,
): Promise<void> {
  const { error } = await supabase.rpc("copy_saved_dietary_needs", {
    p_member_id: memberId,
  });
  if (error) throw error;
}

export async function getAccountDietaryNeeds(
  supabase: SupabaseClient,
): Promise<string[]> {
  const { data, error } = await supabase.from("account_dietary_needs").select("tag");
  if (error) return [];
  return (data ?? []).map((row) => String((row as { tag: string }).tag));
}

export async function getDinnerRoles(
  supabase: SupabaseClient,
  tripId: string,
): Promise<
  {
    id: string;
    member_id: string;
    role_kind: "backstop" | "custom";
    course: string | null;
    label: string | null;
  }[]
> {
  const { data, error } = await supabase
    .from("dinner_roles")
    .select("id, member_id, role_kind, course, label")
    .eq("trip_id", tripId);
  if (error) return [];
  return (data ?? []) as {
    id: string;
    member_id: string;
    role_kind: "backstop" | "custom";
    course: string | null;
    label: string | null;
  }[];
}

export async function getTripDietaryTags(
  supabase: SupabaseClient,
  tripId: string,
): Promise<DietaryTag[]> {
  const { data, error } = await supabase
    .from("dietary_tags")
    .select("*, trip_members!inner(trip_id)")
    .eq("trip_members.trip_id", tripId);

  if (error) throw error;
  return (data ?? []) as DietaryTag[];
}

/**
 * Trips that block self-service account deletion: owned, with someone else
 * already joined. Read eagerly by the account page so the door is visibly
 * shut *before* anyone tries the handle — see 0023 for the policy reasoning.
 */
export async function getTripsBlockingAccountDeletion(
  supabase: SupabaseClient,
): Promise<{ id: string; name: string; kind: TripKind }[]> {
  const { data, error } = await supabase.rpc(
    "trips_blocking_account_deletion",
  );
  if (error) throw error;
  return (data ?? []) as { id: string; name: string; kind: TripKind }[];
}

/** The database half of account deletion — see 0023 for what this does and doesn't touch. */
export async function deleteOwnAccount(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.rpc("delete_own_account");
  if (error) throw error;
}

/** Every trip this user is on, with the role that decides what account deletion does to it. */
export async function getMyTripMemberships(
  supabase: SupabaseClient,
  userId: string,
): Promise<
  { trip_id: string; trip_name: string; kind: TripKind; role: TripMember["role"] }[]
> {
  const { data, error } = await supabase
    .from("trip_members")
    .select("trip_id, role, trips(name, kind)")
    .eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((row) => {
    const trip = row.trips as unknown as { name: string; kind: TripKind } | null;
    return {
      trip_id: row.trip_id as string,
      trip_name: trip?.name ?? "",
      kind: trip?.kind ?? "trip",
      role: row.role as TripMember["role"],
    };
  });
}
