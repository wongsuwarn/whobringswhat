// Mirrors supabase/migrations/0001_init.sql — keep in sync.

export type TripMemberRole = "owner" | "member";

export type ListKind = "packing" | "shopping" | "charge" | "custom";

/**
 * Whether a gathering is a trip (you go away) or an event (everyone converges
 * on one place, usually for a day — a picnic, a barbecue). Drives vocabulary
 * only; it is *not* the same question as whether the dates span one day, which
 * is what governs structural collapse. A day hike is a single-day trip.
 */
export type TripKind = "trip" | "event";

export type ItemStatus = "unclaimed" | "claimed" | "packed" | "not_needed";

export type ItemClaimKind = "assigned" | "offer";

/** null on an item means there's nothing to charge, which is most things. */
export type ChargeState = "needs_charge" | "charged";

export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack";

/**
 * How much the trip's dates are actually claiming. 'month' and 'year' still
 * store a real span (the first and last day of the period) — see 0015.
 */
export type DatePrecision = "day" | "month" | "year";

export interface Trip {
  id: string;
  name: string;
  type: string | null;
  start_date: string | null;
  end_date: string | null;
  /**
   * A civil wall-clock start time ("13:00:00"), for events that happen at a
   * time ("Sunday at 1"). Null for trips and undated/rough events. Never fed
   * into phase — a 1pm picnic is "happening now" all day. See 0029.
   */
  start_time: string | null;
  date_precision: DatePrecision;
  /** Free text and deliberately vague-friendly: "somewhere in the Peaks". */
  location: string | null;
  /**
   * Optional precise destination — unlike `location`, a point you drive to.
   * Stored uppercased; powers the "Directions" link and future weather. Never
   * feeds naming. See 0038.
   */
  postcode: string | null;
  /**
   * True while the name is one we derived from location/type/when. It then
   * follows those details as they change, and the trips list knows not to
   * print the location twice. Typing your own name clears it for good.
   */
  name_is_auto: boolean;
  /** Trip or event — see TripKind. Drives vocabulary, not date shape. */
  kind: TripKind;
  /** A sample trip built by create_demo_trip() — labelled, and disposable. */
  is_demo: boolean;
  share_token: string;
  /**
   * Separate from share_token on purpose — a wrap-up debrief card is meant to
   * travel further than an invite link (posted to a group chat, reshared to
   * Instagram), so it must never double as a way to join the trip. See 0056.
   */
  debrief_token: string;
  /**
   * The short, sayable way in — "AB321". A third capability column alongside
   * share_token and debrief_token, for the same reason they're separate:
   * resetting one must never silently reset another. Null until somebody
   * looks at the trip's invite row, which mints one. See 0074/0086.
   */
  invite_code: string | null;
  /**
   * Which next-time note, if any, is featured on the debrief card. Null by
   * default — a note is free text jotted mid-trip and could be private, so
   * nothing is auto-selected; a trip member opts one in explicitly. See 0056.
   */
  debrief_note_id: string | null;
  created_by: string | null;
  created_at: string;
  /** A dinner is still `kind: "trip"`. Absent or false on every camping trip. */
  is_dinner?: boolean;
  idea?: string | null;
  venue?: string | null;
  venue_notes?: string | null;
  oven_count?: number | null;
  max_headcount?: number | null;
}

export interface TripSubgroup {
  id: string;
  trip_id: string;
  name: string;
  created_at: string;
}

export interface TripMember {
  id: string;
  trip_id: string;
  subgroup_id: string | null;
  user_id: string | null;
  display_name: string;
  role: TripMemberRole;
  /**
   * On the trip but doesn't pack their own bag — a small child. Dependents
   * don't make a trip "a group trip" and never hold claims; they exist so
   * items can be *for* them.
   */
  is_dependent: boolean;
  joined_at: string;
  /**
   * Opaque cross-trip identity, not a row reference — minted once and
   * threaded forward by clone_trip, or reused when the same account joins a
   * fresh trip. Lets gear memory (person_gear) survive "start next trip"
   * without ever requiring an account. See 0042.
   */
  person_key: string | null;
  /**
   * Chosen circle colour (one of the 8 PERSON_COLORS hexes), kept
   * person-level by write-time fan-out in the setter RPCs and threaded
   * forward at member creation. Null = fall back to the id-hash colour.
   * See 0069.
   */
  avatar_color: string | null;
  /**
   * Only meaningful when is_dependent is true — see 0090. When set, anyone
   * outside the dependent's own household (a different subgroup_id) sees
   * only the first initial in place of display_name; the masking itself
   * happens read-side in trip_members_visible, not here.
   */
  anonymize_name: boolean;
  /**
   * The raw address entered on the add-person form, masked per-viewer to
   * null unless the caller is the account that entered it — see 0097.
   * Present (real or masked) whenever read through trip_members_visible.
   */
  invited_email: string | null;
  /**
   * Whether an invite is outstanding on this member (token minted, not yet
   * linked) without revealing the token or address — the "an invite was
   * sent" signal everyone on the trip gets, vs. invited_email which only
   * the inviter sees. See 0097.
   */
  invite_pending: boolean;
  /**
   * Only present on the row add_trip_member hands back directly to the
   * person who just added them (see 0097) — trip_members_visible never
   * exposes the raw token, so this is absent (not null) on every other
   * TripMember read path.
   */
  invite_token?: string | null;
  attendance?: "in" | "probably" | null;
  extra_adults?: number;
  extra_kids?: number;
  keep_dietary_needs?: boolean;
}

export interface ListTemplate {
  id: string;
  name: string;
  description: string | null;
  owner_user_id: string | null;
  source_list_id: string | null;
  visibility: "private" | "public";
  fork_count: number;
  /** Which kind of gathering this starter suits; null fits both. See 0030. */
  applies_to: TripKind | null;
  /**
   * Provenance, frozen at publish time from the source trip's real data —
   * not a live reference, so a later rename/re-date/delete of that trip
   * can't rot it. All null until `published_at` is set. See 0044.
   */
  trip_headcount: number | null;
  trip_nights: number | null;
  trip_season: "winter" | "spring" | "summer" | "autumn" | null;
  trip_location: string | null;
  /** Open next-time notes from the source trip, copied once at publish. */
  errata: string | null;
  /** Null = never published (private-only, or a platform starter). */
  published_at: string | null;
  /**
   * The open-web address (/lists/[slug]) — minted once by
   * publish_template_to_web and never changed, so backlinks survive a
   * rename. Null until the owner takes that separate, explicit step. See 0055.
   */
  slug: string | null;
  /**
   * When the owner explicitly put this on the open web — a further step
   * beyond `visibility = 'public'` (which only ever meant "other signed-in
   * users"). The anon-readable RPCs gate on this, never on visibility.
   */
  published_to_web_at: string | null;
  created_at: string;
}

export interface TemplateItem {
  id: string;
  template_id: string;
  name: string;
  category: string | null;
  quantity_needed: number;
  notes: string | null;
  pack_last: boolean;
  sort_order: number;
}

export interface List {
  id: string;
  trip_id: string;
  name: string;
  kind: ListKind;
  sort_order: number;
  forked_from_template_id: string | null;
  /** null = owned by the whole trip; set = owned by one subgroup. */
  subgroup_id: string | null;
  /**
   * Set = personal to that member: nobody else on the trip can see it, or
   * even that it exists. Enforced in RLS (0070), not just here. Mutually
   * exclusive with `subgroup_id`.
   */
  owner_member_id: string | null;
  created_at: string;
}

export interface Item {
  id: string;
  list_id: string;
  name: string;
  category: string | null;
  /**
   * Null = "someone's bringing one, we haven't said how many" — an opt-in
   * unset state (AddItemForm still defaults new items to a concrete 1), not
   * a substitute for it. `itemHasGap`/`isFullyCovered` in `src/lib/items.ts`
   * are the single source of what null means for coverage; never compare it
   * against a number directly.
   */
  quantity_needed: number | null;
  notes: string | null;
  status: ItemStatus;
  /**
   * Still needs buying — orthogonal to `status`, same family as
   * `charge_state`/`pack_last`: an item can be claimed and still need
   * buying, or (like a stale flag left over after packing) packed and still
   * marked to_buy. Never cleared automatically on a status write; readers
   * that care whether it's still actionable filter it at read time
   * (`i.to_buy && i.status !== "packed"`), the same pattern `residueStats`
   * already uses for `pack_last`. See migration 0098.
   */
  to_buy: boolean;
  /** Independent of `status` — a torch can be packed and flat. */
  charge_state: ChargeState | null;
  /**
   * Can't go in the bag until you're walking out: ice packs in the freezer,
   * the toothbrush, the shoes you're wearing. Orthogonal to `status` — a
   * last-minute item can still also be one you need to buy.
   */
  pack_last: boolean;
  /** Whose stuff it is — a different question from who's bringing it. */
  for_member_id: string | null;
  /**
   * Durable equipment, not a consumable — explicit, never inferred. Gates
   * both gear-memory tracking (person_gear) and the wrap-up "gear that
   * crossed households" filter. See 0042.
   */
  is_gear: boolean;
  sort_order: number;
  meal_id: string | null;
  created_by: string | null;
  created_at: string;
  /** Ordering token for reconciling out-of-order realtime broadcasts (0076). */
  updated_at: string;
  /**
   * Gear borrowed from someone outside the trip entirely — a neighbour, a
   * friend — who has no `trip_members` row for a claim to attach to.
   * Independent of `item_claims`; surfaces its own wrap-up return reminder.
   */
  borrowed_from: string | null;
  borrowed_returned_at: string | null;
  /**
   * Which dietary attributes this (food) item satisfies/avoids — a closed
   * set (`DIETARY_TAGS` in `src/lib/items.ts`), full-replace via
   * `set_item_dietary_tags`. Not the same thing as the person-level
   * `dietary_tags` table: that one is a trip member's own free-text dietary
   * needs. See migration 0102.
   */
  dietary_tags: string[];
  /**
   * A plain photo of this exact item — identifying which brand of
   * sunscreen, what the borrowed cooler looks like. Independent of
   * `is_gear`/person_gear's own gear-photo memory (0052): that one is
   * durable and cross-trip, keyed by claimant + name; this is a one-off
   * fact about this item instance, settable by any list writer. See
   * migration 0111. Exactly one of the two, or neither.
   */
  item_photo_url: string | null;
  item_photo_path: string | null;
  /**
   * Quiet per-item change attribution (captain decision, adversarial UX
   * audit F-15, migration 0118) — who last touched name/category/quantity/
   * notes, and which of those four. Deliberately not a history: one fact,
   * overwritten on every qualifying edit, never a log. Null on an item
   * that's never been edited since creation. `src/lib/items.ts`'s
   * `isNotableChangeAttribution`/`formatChangeAttribution` are the single
   * source of whether/how this renders — never read these three fields
   * directly in a component.
   */
  last_changed_by: string | null;
  last_changed_at: string | null;
  last_changed_field: ItemChangeField | null;
  /** Dinner course. Camping leaves this unset and keeps using `category`. */
  course?: string | null;
  contains_text?: string | null;
  arrival_state?: string | null;
}

/** The four fields `last_changed_field` tracks — see `Item.last_changed_field`. */
export type ItemChangeField = "name" | "category" | "quantity" | "notes";

export interface ItemClaim {
  id: string;
  item_id: string;
  trip_member_id: string;
  quantity_claimed: number;
  kind: ItemClaimKind;
  /** Post-trip: when gear that crossed households was confirmed returned. */
  returned_at: string | null;
  created_at: string;
  /** Ordering token for reconciling out-of-order realtime broadcasts (0076). */
  updated_at: string;
  /**
   * A commitment `clone_trip` carried forward from last year, pencilled in
   * rather than confirmed (migration 0114/0115) — never true for a claim
   * made directly through the app. `confirm_provisional_claim` flips it to
   * false; from then on the claim is indistinguishable from an ordinary one.
   * Coverage math (`itemProgress`/`itemHasGap`/`isFullyCovered`,
   * `src/lib/items.ts`) excludes a provisional claim's quantity from
   * `committed` — that's what makes it still read as an open gap.
   */
  provisional: boolean;
}

/** A row from get_my_gear — a person's own gear inventory across trips. */
export interface PersonGear {
  id: string;
  name: string;
  category: string | null;
  times_brought: number;
  last_trip_id: string | null;
  last_trip_name: string | null;
  last_trip_start: string | null;
  first_seen_at: string;
  last_seen_at: string;
  /** Our own uploaded object's storage path — mutually exclusive with photo_url. */
  photo_path: string | null;
  /** An external, user-pasted photo URL — mutually exclusive with photo_path. */
  photo_url: string | null;
  /** Visible to people we've shared a trip with — opt-in, per item, off by default. */
  shared: boolean;
}

/** A row from get_crew_gear — one shared item belonging to someone we've tripped with. */
export interface CrewGear {
  person_key: string;
  display_name: string;
  gear_id: string;
  name: string;
  category: string | null;
  photo_path: string | null;
  photo_url: string | null;
}

/** A row from suggest_gear_for_trip: what this trip's crew usually brings that isn't already on a list here. */
export interface GearSuggestion {
  trip_member_id: string;
  display_name: string;
  person_gear_id: string;
  name: string;
  category: string | null;
  times_brought: number;
  suggested_list_id: string | null;
}

/** A row from get_trip_gear_photos: one trip member's gear photo, keyed for name-matching against items. */
export interface GearPhotoLookup {
  trip_member_id: string;
  name_key: string;
  photo_path: string | null;
  photo_url: string | null;
}

export interface NextTimeNote {
  id: string;
  trip_id: string;
  note: string;
  created_by: string | null;
  done: boolean;
  created_at: string;
}

/** A want ("anyone got…?") or a spare ("we've got a spare…"). See 0036. */
export type AskDirection = "want" | "spare";
/** A packable thing (resolves onto a list) vs capacity — car/tent/lift. */
export type AskKind = "thing" | "capacity";
export type AskStatus = "open" | "sorted" | "closed";

export interface TripAsk {
  id: string;
  trip_id: string;
  posted_by: string;
  direction: AskDirection;
  kind: AskKind;
  title: string;
  /** Things only; null for capacity. */
  quantity: number | null;
  note: string | null;
  status: AskStatus;
  resolved_by: string | null;
  /** For a resolved thing: the item it dropped onto a list as. */
  resolved_item_id: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface Meal {
  id: string;
  trip_id: string;
  day: string | null;
  slot: MealSlot | null;
  name: string;
  assigned_to: string | null;
  notes: string | null;
  /**
   * A meal out (a pub, a restaurant) instead of a group-cooked meal — same
   * shape as trips.postcode: nullable, uppercased, powers a "Directions"
   * link. The venue itself lives in `name`. See 0040.
   */
  venue_postcode: string | null;
  created_at: string;
}

export interface DietaryTag {
  id: string;
  trip_member_id: string;
  tag: string;
}

/**
 * A message is always anchored to something — an item, an ask, a meal, or
 * (all three null) the trip itself. Discussion attaches to the structure
 * rather than replacing it, which is what keeps this from being a chat room.
 * See 0066.
 */
export interface TripMessage {
  id: string;
  trip_id: string;
  author_member_id: string;
  body: string;
  item_id: string | null;
  ask_id: string | null;
  meal_id: string | null;
  created_at: string;
  /** Generated in the database: the anchor's id, or the literal 'trip'. */
  thread_key: string;
}

/** Your own last-seen mark for one thread. Never anyone else's — see 0066. */
export interface ThreadRead {
  trip_id: string;
  trip_member_id: string;
  thread_key: string;
  last_seen_at: string;
}

// --- Convenience composite shapes used by the UI ---------------------------

export interface ItemWithClaims extends Item {
  claims: (ItemClaim & {
    member: Pick<TripMember, "id" | "display_name" | "avatar_color">;
  })[];
  /** Resolved via get_trip_gear_photos, matched by claimant + name — see bundle.ts. */
  gear_photo_url: string | null;
  /** The matched person_gear row's raw storage path, if it's an upload (not a pasted URL) — needed to clean up on replace. */
  gear_photo_path: string | null;
}

export interface ListWithItems extends List {
  items: ItemWithClaims[];
}

/** An ask with its poster's (and resolver's) name resolved for display. */
export interface AskWithPeople extends TripAsk {
  poster: Pick<TripMember, "id" | "display_name" | "subgroup_id" | "avatar_color">;
  resolver: Pick<TripMember, "id" | "display_name"> | null;
}

/** A message with its author's name (and household) resolved for display. */
export interface MessageWithAuthor extends TripMessage {
  author: Pick<TripMember, "id" | "display_name" | "subgroup_id" | "avatar_color">;
}
