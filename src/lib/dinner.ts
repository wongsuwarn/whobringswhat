import type { ItemClaimKind } from "@/types/models";

/** A dinner is a trip with `trips.is_dinner`. Course is not `category`. */
export const DINNER_COURSES = [
  "starter",
  "main",
  "side",
  "dessert",
  "drinks",
  "essentials",
  "other",
] as const;

export type DinnerCourse = (typeof DINNER_COURSES)[number];

export const ARRIVAL_STATES = [
  "ready_to_eat",
  "needs_oven",
  "needs_hob",
  "needs_fridge",
  "needs_freezer",
] as const;

export type ArrivalState = (typeof ARRIVAL_STATES)[number];

export const ARRIVAL_LABELS: Record<ArrivalState, string> = {
  ready_to_eat: "Ready to eat",
  needs_oven: "Needs oven",
  needs_hob: "Needs hob",
  needs_fridge: "Needs fridge",
  needs_freezer: "Needs freezer",
};

export const COURSE_LABELS: Record<DinnerCourse, string> = {
  starter: "Starters",
  main: "Mains",
  side: "Sides",
  dessert: "Puddings",
  drinks: "Drinks",
  essentials: "Essentials",
  other: "Other",
};

const PORTION_COURSES: DinnerCourse[] = [
  "starter",
  "main",
  "side",
  "dessert",
  "drinks",
  "other",
];

export const DINNER_NAME_MAX = 200;
export const DINNER_SERVES_MAX = 999;
export const DINNER_CONTAINS_MAX = 200;
export const DINNER_NEED_MAX = 80;

const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
] as const;

export function numberWord(n: number): string {
  if (n >= 0 && n < NUMBER_WORDS.length) return NUMBER_WORDS[n];
  return String(n);
}

function capitalise(s: string): string {
  return s.length === 0 ? s : s[0].toUpperCase() + s.slice(1);
}

export function isDinnerCourse(value: string | null | undefined): value is DinnerCourse {
  return DINNER_COURSES.includes(value as DinnerCourse);
}

export function isArrivalState(value: string | null | undefined): value is ArrivalState {
  return ARRIVAL_STATES.includes(value as ArrivalState);
}

export interface HeadcountMember {
  id?: string;
  attendance: "in" | "probably" | null;
  extraAdults: number;
  extraKids: number;
  isDependent: boolean;
}

/** Confirmed and probable parties both count the person plus their +N. */
export function partySize(
  member: HeadcountMember,
  attendance: "in" | "probably",
): number {
  if (member.isDependent || member.attendance !== attendance) return 0;
  return 1 + Math.max(0, member.extraAdults) + Math.max(0, member.extraKids);
}

export function confirmedHeadcount(members: readonly HeadcountMember[]): number {
  return members.reduce((sum, member) => sum + partySize(member, "in"), 0);
}

export function probableHeadcount(members: readonly HeadcountMember[]): number {
  return members.reduce((sum, member) => sum + partySize(member, "probably"), 0);
}

/**
 * Confirmed RSVPs stop at the optional max. Exactly equal is still in.
 * A "probably" never takes a confirmed place.
 */
export function confirmedRsvpFits(
  members: readonly HeadcountMember[],
  maxHeadcount: number | null,
  incoming: {
    attendance: "in" | "probably";
    extraAdults: number;
    extraKids: number;
    replacingId?: string;
  },
): boolean {
  if (incoming.attendance !== "in" || maxHeadcount == null) return true;
  const without = members.filter((member) => member.id !== incoming.replacingId);
  const next =
    confirmedHeadcount(without) +
    1 +
    Math.max(0, incoming.extraAdults) +
    Math.max(0, incoming.extraKids);
  return next <= maxHeadcount;
}

export const DINNER_FULL_MESSAGE = "This dinner is full.";

export function dinnerNameError(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Give it a name.";
  if ([...trimmed].length > DINNER_NAME_MAX) return "That name is too long.";
  return null;
}

export function dinnerServesError(serves: number): string | null {
  if (!Number.isInteger(serves) || serves < 1) return "Portions need to be at least 1.";
  if (serves > DINNER_SERVES_MAX) return "That's more portions than a dinner can hold.";
  return null;
}

export interface DinnerClaim {
  memberId: string;
  quantity: number;
  kind: ItemClaimKind;
  provisional: boolean;
}

export interface DinnerDish {
  id: string;
  name: string;
  course: DinnerCourse | null;
  quantityNeeded: number | null;
  dietaryTags: readonly string[];
  containsText: string | null;
  arrival: ArrivalState | null;
  createdBy: string | null;
  claims: readonly DinnerClaim[];
}

export interface DinnerNeed {
  memberId: string;
  tag: string;
}

export interface DinnerRole {
  id: string;
  memberId: string;
  memberName: string;
  roleKind: "backstop" | "custom";
  course: DinnerCourse | null;
  label: string | null;
}

export interface DinnerBalanceInput {
  items: readonly DinnerDish[];
  members: readonly HeadcountMember[];
  needs: readonly DinnerNeed[];
  roles: readonly DinnerRole[];
  ovenCount: number | null;
  startDate: string | null;
  /** Already formatted, e.g. "4pm". Omitted when the dinner has no time. */
  startTimeLabel: string | null;
  /** Civil today, YYYY-MM-DD, so the 3-day rule doesn't depend on the clock. */
  today: string;
}

export interface CourseBar {
  course: DinnerCourse;
  label: string;
  covered: number;
  target: number;
  gapLine: string | null;
}

export interface EssentialCount {
  id: string;
  name: string;
  covered: number;
  needed: number;
}

export interface DinnerBalance {
  confirmed: number;
  probable: number;
  bars: CourseBar[];
  essentials: EssentialCount[];
  warnings: string[];
}

function committedQuantity(item: DinnerDish): number {
  return item.claims.reduce((sum, claim) => {
    if (claim.kind !== "assigned" || claim.provisional) return sum;
    return sum + claim.quantity;
  }, 0);
}

function isPromise(item: DinnerDish): boolean {
  return item.claims.some((claim) => claim.kind === "assigned" && !claim.provisional);
}

function courseItems(items: readonly DinnerDish[], course: DinnerCourse): DinnerDish[] {
  return items.filter((item) => item.course === course);
}

/** Over 150%: covered/target > 3/2. Equal to 150% does not fire. */
export function isOverFull(covered: number, target: number): boolean {
  if (target <= 0) return false;
  return covered * 2 > target * 3;
}

/** Under 50%. Equal to 50% does not fire. */
export function isUnderHalf(covered: number, target: number): boolean {
  if (target <= 0) return false;
  return covered * 2 < target;
}

/** Under 80%. Equal to 80% does not fire. */
export function isUnderEighty(covered: number, target: number): boolean {
  if (target <= 0) return false;
  return covered * 5 < target * 4;
}

/** Whole days from today to the dinner. Past dates are negative. */
export function calendarDaysUntil(today: string, start: string): number | null {
  const from = civilDay(today);
  const to = civilDay(start);
  if (from == null || to == null) return null;
  return Math.round((to - from) / 86_400_000);
}

function civilDay(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function backstopsFor(roles: readonly DinnerRole[], course: DinnerCourse): string[] {
  const names = roles
    .filter(
      (role) =>
        role.roleKind === "backstop" &&
        (role.course == null || role.course === course),
    )
    .map((role) => role.memberName.trim())
    .filter(Boolean);
  return [...new Set(names)];
}

function backstopPhrase(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]}'s backstopping`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are backstopping`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} are backstopping`;
}

function gapLine(label: string, shortBy: number, names: readonly string[]): string {
  const phrase = backstopPhrase(names);
  const base = `${label} short by ${shortBy}`;
  return phrase ? `${base} — ${phrase}` : base;
}

const PLENTY: Record<DinnerCourse, string> = {
  starter: "starters",
  main: "mains",
  side: "sides",
  dessert: "pudding",
  drinks: "drinks",
  essentials: "essentials",
  other: "other dishes",
};

const SHORT_OF: Record<DinnerCourse, string> = {
  starter: "starters",
  main: "mains",
  side: "sides",
  dessert: "pudding",
  drinks: "drinks",
  essentials: "essentials",
  other: "other dishes",
};

function lopsidedWarning(
  rows: { course: DinnerCourse; covered: number; target: number }[],
): string | null {
  const overs = rows.filter((row) => isOverFull(row.covered, row.target));
  const unders = rows.filter((row) => isUnderHalf(row.covered, row.target));
  if (overs.length === 0 || unders.length === 0) return null;
  const over = overs.reduce((best, row) =>
    row.covered / row.target > best.covered / best.target ? row : best,
  );
  const under = unders.reduce((best, row) =>
    row.covered / row.target < best.covered / best.target ? row : best,
  );
  if (over.course === "dessert" && under.course === "side") {
    return "Plenty of pudding, nothing green yet.";
  }
  return `Plenty of ${PLENTY[over.course]}, not enough ${SHORT_OF[under.course]} yet.`;
}

const DIET_NEEDS = [
  "vegan",
  "vegetarian",
  "gluten-free",
  "dairy-free",
  "halal",
  "kosher",
  "nut-free",
] as const;

type DietNeed = (typeof DIET_NEEDS)[number];

function normaliseNeed(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, " ");
}

function isAllergyPhrase(tag: string): boolean {
  return /allerg/.test(normaliseNeed(tag));
}

function dietOf(tag: string): DietNeed | null {
  if (isAllergyPhrase(tag)) return null;
  const text = normaliseNeed(tag);
  if (text === "vegan") return "vegan";
  if (text === "vegetarian") return "vegetarian";
  if (text === "gluten-free" || text === "gluten free") return "gluten-free";
  if (text === "dairy-free" || text === "dairy free") return "dairy-free";
  if (text === "halal") return "halal";
  if (text === "kosher") return "kosher";
  if (text === "nut-free" || text === "nut free") return "nut-free";
  return null;
}

function mainSatisfies(tags: readonly string[], need: DietNeed): boolean {
  const set = new Set(tags.map((tag) => tag.toLowerCase()));
  if (need === "vegetarian") return set.has("vegetarian") || set.has("vegan");
  if (need === "nut-free") return set.has("nut-free");
  return set.has(need);
}

const NEED_NOUN: Record<DietNeed, [string, string]> = {
  vegan: ["vegan", "vegans"],
  vegetarian: ["vegetarian", "vegetarians"],
  "gluten-free": ["gluten-free guest", "gluten-free guests"],
  "dairy-free": ["dairy-free guest", "dairy-free guests"],
  halal: ["halal guest", "halal guests"],
  kosher: ["kosher guest", "kosher guests"],
  "nut-free": ["nut-free guest", "nut-free guests"],
};

function nothingForNeedWarnings(
  mains: readonly DinnerDish[],
  needs: readonly DinnerNeed[],
): string[] {
  const promised = mains.filter(isPromise);
  const people = new Map<DietNeed, Set<string>>();
  for (const need of needs) {
    const diet = dietOf(need.tag);
    if (!diet) continue;
    const current = people.get(diet) ?? new Set<string>();
    current.add(need.memberId);
    people.set(diet, current);
  }
  const veganPeople = people.get("vegan") ?? new Set<string>();
  const vegetarians = people.get("vegetarian");
  if (vegetarians) {
    for (const id of veganPeople) vegetarians.delete(id);
    if (vegetarians.size === 0) people.delete("vegetarian");
  }
  const warnings: string[] = [];
  for (const diet of DIET_NEEDS) {
    const ids = people.get(diet);
    if (!ids || ids.size === 0) continue;
    if (promised.some((item) => mainSatisfies(item.dietaryTags, diet))) continue;
    const [one, many] = NEED_NOUN[diet];
    const noun = ids.size === 1 ? one : many;
    const count = ids.size === 1 ? "the" : `the ${numberWord(ids.size)}`;
    warnings.push(`Nothing yet for ${count} ${noun}.`);
  }
  return warnings;
}

type Allergen = "nuts" | "dairy" | "gluten" | "egg";

const ALLERGEN_GUEST: Record<Allergen, string> = {
  nuts: "nut-free",
  dairy: "dairy-free",
  gluten: "gluten-free",
  egg: "egg-free",
};

function containsAllergen(item: DinnerDish, allergen: Allergen): boolean {
  const text = (item.containsText ?? "").toLowerCase();
  if (!text.trim()) return false;
  if (allergen === "nuts") {
    return /\b(nuts?|peanuts?|pecans?|almonds?|walnuts?|cashews?|hazelnuts?|pistachios?)\b/.test(
      text,
    );
  }
  if (allergen === "dairy") return /\b(dairy|milk|cheese|cream|butter)\b/.test(text);
  if (allergen === "gluten") return /\b(gluten|wheat)\b/.test(text);
  return /\beggs?\b/.test(text);
}

function guestHasAllergen(tag: string, allergen: Allergen): boolean {
  const text = normaliseNeed(tag);
  if (allergen === "nuts") {
    return /\b(nuts?|peanuts?)\b/.test(text) || text === "nut-free" || text === "nut free";
  }
  if (allergen === "dairy") {
    return /\b(dairy|milk|cheese)\b/.test(text) || text === "dairy-free" || text === "dairy free";
  }
  if (allergen === "gluten") {
    return /\b(gluten|wheat)\b/.test(text) || text === "gluten-free" || text === "gluten free";
  }
  return /\beggs?\b/.test(text) || text === "egg-free" || text === "egg free";
}

function allergenWarnings(
  items: readonly DinnerDish[],
  needs: readonly DinnerNeed[],
): string[] {
  const warnings: string[] = [];
  const allergens: Allergen[] = ["nuts", "dairy", "gluten", "egg"];
  for (const allergen of allergens) {
    const dishes = items.filter((item) => containsAllergen(item, allergen)).length;
    const guests = new Set(
      needs.filter((need) => guestHasAllergen(need.tag, allergen)).map((need) => need.memberId),
    ).size;
    if (dishes === 0 || guests === 0) continue;
    const dish =
      dishes === 1 ? "One dish contains" : `${capitalise(numberWord(dishes))} dishes contain`;
    const guest =
      guests === 1
        ? `one guest is ${ALLERGEN_GUEST[allergen]}`
        : `${numberWord(guests)} guests are ${ALLERGEN_GUEST[allergen]}`;
    warnings.push(`${dish} ${allergen}; ${guest}.`);
  }
  return warnings;
}

function ovenWarning(
  items: readonly DinnerDish[],
  ovenCount: number | null,
  startTimeLabel: string | null,
): string | null {
  const wanting = items.filter((item) => item.arrival === "needs_oven" && isPromise(item)).length;
  const ovens = ovenCount ?? 2;
  if (wanting <= ovens) return null;
  const when = startTimeLabel ? ` at ${startTimeLabel}` : "";
  if (wanting === 1) return `One thing wants the oven${when}.`;
  return `${capitalise(numberWord(wanting))} things want the oven${when}.`;
}

function shortWarnings(
  rows: { course: DinnerCourse; covered: number; target: number }[],
  roles: readonly DinnerRole[],
  daysUntil: number | null,
): string[] {
  if (daysUntil == null || daysUntil < 0 || daysUntil > 3) return [];
  const warnings: string[] = [];
  for (const row of rows) {
    if (!isUnderEighty(row.covered, row.target)) continue;
    const shortBy = row.target - row.covered;
    const label = COURSE_LABELS[row.course];
    const portion = shortBy === 1 ? "portion" : "portions";
    const phrase = backstopPhrase(backstopsFor(roles, row.course));
    const base = `${label} are ${shortBy} ${portion} short`;
    warnings.push(phrase ? `${base} — ${phrase}.` : `${base}.`);
  }
  return warnings;
}

export function dinnerBalance(input: DinnerBalanceInput): DinnerBalance {
  const confirmed = confirmedHeadcount(input.members);
  const probable = probableHeadcount(input.members);
  const bars: CourseBar[] = [];
  const portionRows: { course: DinnerCourse; covered: number; target: number }[] = [];

  for (const course of PORTION_COURSES) {
    const dishes = courseItems(input.items, course);
    if (dishes.length === 0) continue;
    const covered = dishes.reduce((sum, item) => sum + committedQuantity(item), 0);
    portionRows.push({ course, covered, target: confirmed });
    const shortBy = confirmed - covered;
    bars.push({
      course,
      label: COURSE_LABELS[course],
      covered,
      target: confirmed,
      gapLine:
        confirmed > 0 && shortBy > 0
          ? gapLine(COURSE_LABELS[course], shortBy, backstopsFor(input.roles, course))
          : null,
    });
  }

  const essentials = courseItems(input.items, "essentials").map((item) => ({
    id: item.id,
    name: item.name,
    covered: committedQuantity(item),
    needed: item.quantityNeeded ?? 0,
  }));

  const days = input.startDate ? calendarDaysUntil(input.today, input.startDate) : null;
  const warnings = [
    lopsidedWarning(portionRows),
    ...nothingForNeedWarnings(courseItems(input.items, "main"), input.needs),
    ...allergenWarnings(input.items, input.needs),
    ovenWarning(input.items, input.ovenCount, input.startTimeLabel),
    ...shortWarnings(portionRows, input.roles, days),
  ].filter((warning): warning is string => warning != null);

  return { confirmed, probable, bars, essentials, warnings };
}

export interface DinnerActor {
  memberId: string;
  isHost: boolean;
}

/**
 * Null means this is not a dinner, so camping keeps `can_write_list`.
 * On a dinner the dish's content belongs to its creator. Another person's
 * claim changes only that claim's quantity. The host can remove anything
 * and cannot rewrite a dish they did not create. A legacy row with no
 * creator is the trip owner's to edit.
 */
export function dinnerContentRights(
  isDinner: boolean,
  actor: DinnerActor | null,
  item: { createdBy: string | null; claims: readonly DinnerClaim[] },
): { edit: boolean; delete: boolean } | null {
  if (!isDinner) return null;
  if (!actor) return { edit: false, delete: false };
  const edit =
    item.createdBy === actor.memberId || (item.createdBy == null && actor.isHost);
  return { edit, delete: edit || actor.isHost };
}

export interface DinnerMemberState {
  id: string;
  displayName: string;
  attendance: "in" | "probably" | null;
  extraAdults: number;
  extraKids: number;
  isDependent: boolean;
  role: "owner" | "member";
}

export interface DinnerSnapshot {
  ovenCount: number | null;
  maxHeadcount: number | null;
  startDate: string | null;
  startTime: string | null;
  venue: string | null;
  venueNotes: string | null;
  idea: string | null;
  members: DinnerMemberState[];
  needs: DinnerNeed[];
  roles: DinnerRole[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Broadcast `dinner` object → the snapshot the balance view reads. */
export function dinnerSnapshotFromBroadcast(value: unknown): DinnerSnapshot | null {
  const row = asRecord(value);
  if (!row) return null;
  const members = Array.isArray(row.members) ? row.members : [];
  const roles = Array.isArray(row.roles) ? row.roles : [];
  return {
    ovenCount: typeof row.oven_count === "number" ? row.oven_count : null,
    maxHeadcount: typeof row.max_headcount === "number" ? row.max_headcount : null,
    startDate: asString(row.start_date),
    startTime: asString(row.start_time),
    venue: asString(row.venue),
    venueNotes: asString(row.venue_notes),
    idea: asString(row.idea),
    members: members.flatMap((entry) => {
      const member = asRecord(entry);
      if (!member || typeof member.id !== "string") return [];
      const attendance = member.attendance === "in" || member.attendance === "probably"
        ? member.attendance
        : null;
      return [{
        id: member.id,
        displayName: asString(member.display_name) ?? "Guest",
        attendance,
        extraAdults: typeof member.extra_adults === "number" ? member.extra_adults : 0,
        extraKids: typeof member.extra_kids === "number" ? member.extra_kids : 0,
        isDependent: member.is_dependent === true,
        role: member.role === "owner" ? "owner" : "member",
      }];
    }),
    // Dietary needs are not on this payload. A leaked `needs` key is
    // ignored; the client refetches dietary_tags under RLS.
    needs: [],
    roles: roles.flatMap((entry) => {
      const role = asRecord(entry);
      if (!role || typeof role.id !== "string" || typeof role.member_id !== "string") return [];
      const course = isDinnerCourse(asString(role.course)) ? asString(role.course) : null;
      return [{
        id: role.id,
        memberId: role.member_id,
        memberName: asString(role.member_name) ?? "Someone",
        roleKind: role.role_kind === "custom" ? "custom" : "backstop",
        course: course as DinnerCourse | null,
        label: asString(role.label),
      }];
    }),
  };
}

export function dishesFromItems(
  items: readonly {
    id: string;
    name: string;
    course?: string | null;
    quantity_needed: number | null;
    dietary_tags: readonly string[];
    contains_text?: string | null;
    arrival_state?: string | null;
    created_by: string | null;
    claims: readonly {
      trip_member_id: string;
      quantity_claimed: number;
      kind: ItemClaimKind;
      provisional: boolean;
    }[];
  }[],
): DinnerDish[] {
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    course: isDinnerCourse(item.course) ? item.course : null,
    quantityNeeded: item.quantity_needed,
    dietaryTags: item.dietary_tags,
    containsText: item.contains_text ?? null,
    arrival: isArrivalState(item.arrival_state) ? item.arrival_state : null,
    createdBy: item.created_by,
    claims: item.claims.map((claim) => ({
      memberId: claim.trip_member_id,
      quantity: claim.quantity_claimed,
      kind: claim.kind,
      provisional: claim.provisional,
    })),
  }));
}

/** Civil date in UTC, so server and client agree on the 3-day window. */
export function civilTodayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Server rows (trip, members, tags, roles) → the snapshot the balance view reads. */
export function dinnerSnapshotFromRows(input: {
  ovenCount: number | null;
  maxHeadcount: number | null;
  startDate: string | null;
  startTime: string | null;
  venue: string | null;
  venueNotes: string | null;
  idea: string | null;
  members: readonly {
    id: string;
    display_name: string;
    attendance?: "in" | "probably" | null;
    extra_adults?: number;
    extra_kids?: number;
    is_dependent: boolean;
    role: "owner" | "member";
  }[];
  needs: readonly { trip_member_id: string; tag: string }[];
  roles: readonly {
    id: string;
    member_id: string;
    role_kind: "backstop" | "custom";
    course: string | null;
    label: string | null;
  }[];
}): DinnerSnapshot {
  const names = new Map(input.members.map((member) => [member.id, member.display_name]));
  return {
    ovenCount: input.ovenCount,
    maxHeadcount: input.maxHeadcount,
    startDate: input.startDate,
    startTime: input.startTime,
    venue: input.venue,
    venueNotes: input.venueNotes,
    idea: input.idea,
    members: input.members.map((member) => ({
      id: member.id,
      displayName: member.display_name,
      attendance: member.attendance === "in" || member.attendance === "probably" ? member.attendance : null,
      extraAdults: member.extra_adults ?? 0,
      extraKids: member.extra_kids ?? 0,
      isDependent: member.is_dependent,
      role: member.role === "owner" ? "owner" : "member",
    })),
    needs: input.needs.map((need) => ({ memberId: need.trip_member_id, tag: need.tag })),
    roles: input.roles.map((role) => ({
      id: role.id,
      memberId: role.member_id,
      memberName: names.get(role.member_id) ?? "Someone",
      roleKind: role.role_kind,
      course: isDinnerCourse(role.course) ? role.course : null,
      label: role.label,
    })),
  };
}
