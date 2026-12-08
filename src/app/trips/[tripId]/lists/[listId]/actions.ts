"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { tryAction } from "@/lib/action-errors";
import { createClient } from "@/lib/supabase/server";
import {
  acceptOffer,
  addItem,
  adjustItemQuantityNeeded,
  applyTemplateToList,
  bulkUpdateItems,
  claimItem,
  confirmProvisionalClaim,
  convertClaimKind,
  deleteItem,
  deleteList,
  getItem,
  getItemWithClaims,
  importItems,
  moveItem,
  setChargeState,
  setClaimQuantity,
  setItemDietaryTags,
  setItemFor,
  setItemGear,
  setItemPhoto,
  setItemStatus,
  setItemToBuy,
  setListName,
  setListScope,
  setPackLast,
  unclaimItem,
  updateItem,
  type BulkAction,
} from "@/lib/data/trips";
import { setMyGearPhotoForItem } from "@/lib/data/gear";
import {
  dinnerNameError,
  dinnerServesError,
  isArrivalState,
  isDinnerCourse,
} from "@/lib/dinner";
import { DIETARY_TAGS, itemProgress, resolveAddItemQuantity } from "@/lib/items";
import { safeReturnTo } from "@/lib/return-to";
import { looksLikeHeader, parseImport } from "@/lib/import";
import type { Item } from "@/types/models";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

export async function addItemAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  // Lets the same form render on the trip page's inline sole-list workspace
  // (SoleListSection) as well as the full list page — without this the
  // control would always land back on the full list page regardless of
  // where it was actually submitted from.
  const back =
    safeReturnTo(String(formData.get("return_to") ?? "")) ??
    `/trips/${tripId}/lists/${listId}`;

  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    redirect(`${back}?error=Item name is required`);
  }

  const quantityRaw = String(formData.get("quantity_needed") ?? "").trim();
  const quantity = Number.parseInt(quantityRaw, 10);
  const category = String(formData.get("category") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();

  // Quick-add always self-claims — the client sends assign_to unconditionally
  // as the current member, with no visible choice (captain decision
  // 2026-08-02, see AddItemQuantityAssign.tsx).
  const assignTo = String(formData.get("assign_to") ?? "").trim();

  // A rare RPC-level failure (permission race, transient error) shouldn't
  // discard what was typed — echo every field back onto the landing URL so
  // tryAction's own `?error=` append lands on a form that still has them.
  // Prefixed add_* to avoid colliding with this page's own filter/search
  // query params (?category=, ?q=, etc.), which mean something else there.
  // assign_to isn't echoed — it's never user-visible input, just the
  // constant self-claim the form always sends.
  const retryParams = new URLSearchParams();
  retryParams.set("add_name", name);
  if (category) retryParams.set("add_category", category);
  if (quantityRaw) retryParams.set("add_quantity_needed", quantityRaw);
  if (notes) retryParams.set("add_notes", notes);
  const retryLanding = `${back}?${retryParams.toString()}`;

  if (formData.get("dinner") === "1") {
    const nameError = dinnerNameError(name);
    const serves = Number.parseInt(quantityRaw, 10);
    const servesError = dinnerServesError(Number.isFinite(serves) ? serves : Number.NaN);
    const courseRaw = String(formData.get("course") ?? "").trim();
    const arrivalRaw = String(formData.get("arrival_state") ?? "").trim();
    const contains = String(formData.get("contains_text") ?? "").trim();
    const proposal = formData.get("proposal") === "1";
    const tags = formData
      .getAll("dietary_tag")
      .map((tag) => String(tag))
      .filter((tag) => (DIETARY_TAGS as readonly string[]).includes(tag));
    if (nameError || servesError) {
      const echo = new URLSearchParams(retryParams);
      if (courseRaw) echo.set("add_course", courseRaw);
      if (arrivalRaw) echo.set("add_arrival", arrivalRaw);
      if (contains) echo.set("add_contains", contains);
      if (proposal) echo.set("add_proposal", "1");
      redirect(`${back}?${echo.toString()}&error=${encodeURIComponent(nameError ?? servesError ?? "")}`);
    }
    let newItemId: string | null = null;
    let newClaimId: string | null = null;
    await tryAction(retryLanding, async () => {
      const item = await addItem(supabase, {
        list_id: listId,
        name,
        category: null,
        quantity_needed: serves,
        notes: notes || null,
        unset_quantity: false,
        course: isDinnerCourse(courseRaw) ? courseRaw : "other",
        contains_text: contains,
        arrival_state: isArrivalState(arrivalRaw) ? arrivalRaw : "",
        dietary_tags: tags,
      });
      newItemId = item.id;
      if (!proposal && assignTo) {
        const { claimId } = await claimItem(supabase, item.id, serves, "assigned", assignTo);
        newClaimId = claimId;
      }
    });
    revalidatePath(`/trips/${tripId}`, "layout");
    const addedParams = new URLSearchParams({ added: name });
    if (newItemId) addedParams.set("added_id", newItemId);
    if (newClaimId) addedParams.set("added_claim_id", newClaimId);
    redirect(`${back}${back.includes("?") ? "&" : "?"}${addedParams.toString()}`);
  }

  const parsedQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  const { quantityNeeded, claimQuantity } = resolveAddItemQuantity(
    Boolean(assignTo),
    parsedQuantity,
  );

  let newItemId: string | null = null;
  let newClaimId: string | null = null;
  await tryAction(retryLanding, async () => {
    const item = await addItem(supabase, {
      list_id: listId,
      name,
      category: category || null,
      quantity_needed: quantityNeeded ?? 1,
      notes: notes || null,
      unset_quantity: quantityNeeded === null,
    });
    newItemId = item.id;

    if (assignTo && claimQuantity !== null) {
      const { claimId } = await claimItem(
        supabase,
        item.id,
        claimQuantity,
        "assigned",
        assignTo,
      );
      newClaimId = claimId;
    }
  });

  // Same Router-Cache reasoning as deleteItemAction: without this, a newly
  // added item is missing from TripStoreProvider's client store (mounted in
  // the trip layout) until a real reload — visible as the item sheet
  // refusing to open for it, since ItemSheetSlot looks the item up in
  // `store.lists`, not server props.
  revalidatePath(`/trips/${tripId}`, "layout");
  // Captain feedback (2026-08-01): the quick-add bar reset with no
  // confirmation at all, so a user had to scroll down to check the add
  // actually worked. `?added=<name>` is read by AddedItemBanner (rendered
  // right beside AddItemForm on both call sites) into a brief "Added X"
  // confirmation — the server-rendered baseline, since a plain query param
  // survives with JS off; AddedItemBanner is what auto-dismisses it and
  // strips the param when JS is available. `added_id` rides alongside so the
  // banner can link the name to the new item's row and scroll/flash it
  // (captain feedback 2026-08-02) — same short, distinct-prefixed
  // redirect-echo convention as add_name/add_category above. `added_claim_id`
  // is the self-claim quick-add just made (adversarial UX audit F-08,
  // 2026-08-02) — AddedItemBanner uses it to offer a one-tap Undo that
  // unclaims it, without which the banner has no way to name which claim to
  // withdraw.
  const addedParams = new URLSearchParams({ added: name });
  if (newItemId) addedParams.set("added_id", newItemId);
  if (newClaimId) addedParams.set("added_claim_id", newClaimId);
  redirect(`${back}${back.includes("?") ? "&" : "?"}${addedParams.toString()}`);
}

export async function updateItemAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const supabase = await requireUser();

  // Reached from the item sheet's name/notes inline edits — takes an
  // explicit return_to, same convention as every other sheet action, so
  // saving lands back on the still-open sheet rather than the plain list
  // page.
  const back = landing(formData);
  // Quantity is edited via the sheet's stepper/"Not sure how many" toggle
  // (§7.2), not here — read the row's current value (numeric or unset)
  // rather than trusting a form field that doesn't carry it. `?? 1`
  // only covers `existing` itself being missing (item deleted mid-edit);
  // an unset (null) quantity on a real row must round-trip as unset, not
  // get silently coerced to 1.
  const existing = await getItem(supabase, itemId);
  await tryAction(back, () =>
    updateItem(supabase, {
      item_id: itemId,
      name: String(formData.get("name") ?? "").trim(),
      category: String(formData.get("category") ?? "").trim() || null,
      quantity_needed: existing ? existing.quantity_needed : 1,
      notes: String(formData.get("notes") ?? "").trim() || null,
    }),
  );

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * The title-line quantity stepper (report §7.2) — two forms (−/+), each
 * submitting the item's already-computed next value. `update_item` has no
 * floor check of its own, so this re-derives the floor
 * (`max(1, committed)`) server-side rather than trusting the submitted
 * value, the same defense-in-depth the optimistic dispatch path applies.
 */
export async function setItemQuantityNeededAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const requested = Number.parseInt(
    String(formData.get("quantity_needed") ?? ""),
    10,
  );
  const supabase = await requireUser();

  const back = landing(formData);
  const item = await getItemWithClaims(supabase, itemId);
  if (item) {
    const floor = Math.max(1, itemProgress(item).committed);
    const quantity = Math.max(
      Number.isFinite(requested) ? requested : floor,
      floor,
    );
    await tryAction(back, () =>
      updateItem(supabase, {
        item_id: itemId,
        name: item.name,
        category: item.category,
        quantity_needed: quantity,
        notes: item.notes,
      }),
    );
  }

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * The stepper's "−"/"+" buttons (report §7.2, migration 0109). Unlike
 * `setItemQuantityNeededAction` above (still used by "Set a number", which
 * really does mean "set it to exactly this"), this never computes or
 * receives an absolute next value — it sends a signed delta straight to
 * `adjust_item_quantity_needed`, which re-derives the floor and applies the
 * delta atomically inside one UPDATE, server-side. That's what makes two
 * concurrent "+1"s (this no-JS fallback path, or two different devices)
 * compose to +2 instead of the second silently overwriting the first's
 * result — the confirmed data-loss bug this migration exists to fix.
 */
export async function adjustItemQuantityNeededAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const delta = Number.parseInt(String(formData.get("delta") ?? ""), 10);
  const supabase = await requireUser();

  const back = landing(formData);
  if (Number.isFinite(delta) && delta !== 0) {
    await tryAction(back, () => adjustItemQuantityNeeded(supabase, itemId, delta));
  }

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * "Not sure how many" — clears quantity_needed to null (Picnic-blanket
 * case: someone's bringing one, nobody's declared a target count). Not the
 * stepper's minus button, which has its own distinct meaning (floors at
 * `max(1, committed)`) — this is a separate, explicit toggle. Same
 * read-the-row-write-it-back shape as setItemCategoryAction/
 * setItemBorrowedFromAction, so name/category/notes survive untouched.
 */
export async function setItemQuantityUnsetAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const supabase = await requireUser();

  const back = landing(formData);
  const item = await getItem(supabase, itemId);
  if (item) {
    await tryAction(back, () =>
      updateItem(supabase, {
        item_id: itemId,
        name: item.name,
        category: item.category,
        quantity_needed: null,
        notes: item.notes,
      }),
    );
  }

  revalidateTripFromPath(back);
  redirect(back);
}

export async function deleteItemAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const itemId = String(formData.get("item_id"));
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => deleteItem(supabase, itemId));

  // A redirect to the same URL the sheet was opened from would otherwise
  // serve the trip layout (TripStoreProvider's `initial`, mounted in
  // trips/[tripId]/layout.tsx) from the Router Cache — the layout segment
  // isn't refreshed by the action's own redirect the way the page segment
  // is, so the deleted item stays live in the client store until a real
  // reload (same reasoning as addMemberAction's comment in
  // trips/[tripId]/actions.ts). Busting the whole trip subtree keeps the
  // item sheet, aggregate counts and any other trip-store reader in sync.
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}

/**
 * Every action reachable from the item sheet takes an explicit `return_to`,
 * so it can land back on the still-open sheet (`?item=<id>`) rather than
 * closing it on each edit. Falls back to the plain list URL for callers that
 * don't pass one.
 */
function landing(formData: FormData) {
  const explicit = safeReturnTo(String(formData.get("return_to") ?? ""));
  if (explicit) return explicit;
  return `/trips/${String(formData.get("trip_id"))}/lists/${String(formData.get("list_id"))}`;
}

/**
 * Busts the trip layout's Router Cache (same reasoning as addItemAction's
 * own comment) after a mutation whose control isn't wrapped in `EnhancedForm`
 * — the no-JS/not-yet-hydrated/optimistic-dispatch-failure fallback path —
 * or TripStoreProvider's client store (mounted in trips/[tripId]/layout.tsx)
 * goes stale until a real reload: aggregate counts, the item sheet's own
 * lookup, and every row wrapped in `StoreItem` all read from it.
 *
 * Derives tripId from the landing path rather than trusting a `trip_id` form
 * field — several callers (`ItemRow.tsx`'s tick control, `QuickClaimButton`)
 * don't carry one, only `item_id`/`return_to`, so reading `formData` directly
 * would silently no-op for those.
 */
function revalidateTripFromPath(path: string) {
  const tripId = path.match(/^\/trips\/([^/?]+)/)?.[1];
  if (tripId) revalidatePath(`/trips/${tripId}`, "layout");
}

export async function claimItemAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const kind = String(formData.get("kind") ?? "assigned") as "assigned" | "offer";
  const quantityRaw = Number.parseInt(
    String(formData.get("quantity") ?? "1"),
    10,
  );
  const quantity =
    Number.isFinite(quantityRaw) && quantityRaw > 0 ? quantityRaw : 1;
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => claimItem(supabase, itemId, quantity, kind));

  revalidateTripFromPath(back);
  redirect(back);
}

/** Take someone up on their "I have a spare" — the offer becomes a commitment. */
export async function acceptOfferAction(formData: FormData) {
  const claimId = String(formData.get("claim_id"));
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => acceptOffer(supabase, claimId));

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * Converts your own existing claim between "I'll bring it" (assigned) and
 * "I have a spare" (offer) — one atomic RPC (convert_claim_kind, 0110), not
 * an unclaim-then-reclaim, so a race between two edits of the same claim
 * can't leave it duplicated or dropped.
 */
export async function convertClaimKindAction(formData: FormData) {
  const claimId = String(formData.get("claim_id"));
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => convertClaimKind(supabase, claimId));

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * "You brought this last time — still bringing it?" — turns a `clone_trip`-
 * carried provisional claim into an ordinary commitment (migration
 * 0114/0115). Withdrawing one instead is `unclaimItemAction`, unchanged —
 * it's still a real claim row.
 */
export async function confirmProvisionalClaimAction(formData: FormData) {
  const claimId = String(formData.get("claim_id"));
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => confirmProvisionalClaim(supabase, claimId));

  revalidateTripFromPath(back);
  redirect(back);
}

/** "Actually, I can bring 2" — adjust how many an existing claim covers. */
export async function setClaimQuantityAction(formData: FormData) {
  const claimId = String(formData.get("claim_id"));
  const quantityRaw = Number.parseInt(String(formData.get("quantity")), 10);
  const supabase = await requireUser();

  const back = landing(formData);
  if (Number.isFinite(quantityRaw) && quantityRaw > 0) {
    await tryAction(back, () => setClaimQuantity(supabase, claimId, quantityRaw));
  }

  revalidateTripFromPath(back);
  redirect(back);
}

export async function setItemCategoryAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const category = String(formData.get("category") ?? "").trim();
  const supabase = await requireUser();

  const back = landing(formData);
  const item = await getItem(supabase, itemId);
  if (item) {
    await tryAction(back, () =>
      updateItem(supabase, {
        item_id: itemId,
        name: item.name,
        // Tapping the category an item already has clears it, so the chips
        // work as a toggle rather than a one-way door.
        category: item.category === category ? null : category || null,
        quantity_needed: item.quantity_needed,
        notes: item.notes,
      }),
    );
  }

  revalidateTripFromPath(back);
  redirect(back);
}

async function patchDinnerField(
  formData: FormData,
  patch: { course?: string; arrival_state?: string; contains_text?: string },
) {
  const itemId = String(formData.get("item_id"));
  const supabase = await requireUser();
  const back = landing(formData);
  const item = await getItem(supabase, itemId);
  if (item) {
    await tryAction(back, () =>
      updateItem(supabase, {
        item_id: itemId,
        name: item.name,
        category: item.category,
        quantity_needed: item.quantity_needed,
        notes: item.notes,
        ...patch,
      }),
    );
  }
  revalidateTripFromPath(back);
  redirect(back);
}

export async function setItemCourseAction(formData: FormData) {
  const course = String(formData.get("course") ?? "").trim();
  const itemId = String(formData.get("item_id"));
  const supabase = await requireUser();
  const existing = await getItem(supabase, itemId);
  await patchDinnerField(formData, {
    course: existing?.course === course ? "" : course,
  });
}

export async function setItemArrivalAction(formData: FormData) {
  const arrival = String(formData.get("arrival_state") ?? "").trim();
  const itemId = String(formData.get("item_id"));
  const supabase = await requireUser();
  const existing = await getItem(supabase, itemId);
  await patchDinnerField(formData, {
    arrival_state: existing?.arrival_state === arrival ? "" : arrival,
  });
}

export async function setItemContainsAction(formData: FormData) {
  await patchDinnerField(formData, {
    contains_text: String(formData.get("contains_text") ?? "").trim(),
  });
}

/**
 * Assigning to someone else, not yourself — appears on the list page and on
 * the trip-wide "Assigned to" view, so the caller says where to land after.
 */
export async function assignItemAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const memberId = String(formData.get("member_id") ?? "").trim();
  const returnTo = String(formData.get("return_to"));
  const supabase = await requireUser();

  if (memberId) {
    await tryAction(returnTo, () =>
      claimItem(supabase, itemId, 1, "assigned", memberId),
    );
  }

  revalidateTripFromPath(returnTo);
  redirect(returnTo);
}

export async function unclaimItemAction(formData: FormData) {
  const returnTo =
    String(formData.get("return_to") ?? "").trim() ||
    `/trips/${String(formData.get("trip_id"))}/lists/${String(formData.get("list_id"))}`;
  const claimId = String(formData.get("claim_id"));
  const supabase = await requireUser();

  await tryAction(returnTo, () => unclaimItem(supabase, claimId));

  revalidateTripFromPath(returnTo);
  redirect(returnTo);
}

export async function setItemStatusAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const status = String(formData.get("status")) as Item["status"];
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => setItemStatus(supabase, itemId, status));

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * Charging controls appear both on a list and on the trip-wide charging view,
 * so the caller says where to land afterwards.
 */
export async function setChargeStateAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const state = String(formData.get("charge_state") ?? "").trim();
  const returnTo = String(formData.get("return_to"));
  const supabase = await requireUser();

  await tryAction(returnTo, () =>
    setChargeState(
      supabase,
      itemId,
      state === "" ? null : (state as Item["charge_state"]),
    ),
  );

  revalidateTripFromPath(returnTo);
  redirect(returnTo);
}

/**
 * "Can't pack it until I'm leaving" — the freezer/toothbrush/shoes-you're-
 * wearing flag. Pools into Mine as the grab-on-the-way-out pile.
 */
export async function setPackLastAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const value = String(formData.get("pack_last")) === "true";
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => setPackLast(supabase, itemId, value));

  revalidateTripFromPath(back);
  redirect(back);
}

/** Still needs buying — orthogonal to status (0098/D1). */
export async function setItemToBuyAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const value = String(formData.get("to_buy")) === "true";
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => setItemToBuy(supabase, itemId, value));

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * Which dietary attributes this item satisfies/avoids — a full replace of
 * the whole selected set (0102), not the person-level dietary tags.
 */
export async function setItemDietaryTagsAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  // A single comma-joined field, not `getAll` — this mirrors the
  // `TickIntent`'s own `value` shape exactly, which is what lets
  // `EnhancedForm`'s fallback-POST race guard (`TOGGLE_FIELD_NAME`) force a
  // single hidden field back to the intended value the same way it already
  // does for `status`/`pack_last`/`to_buy`.
  const raw = String(formData.get("dietary_tags") ?? "");
  const tags = raw
    .split(",")
    .map((t) => t.trim())
    .filter((t): t is (typeof DIETARY_TAGS)[number] =>
      (DIETARY_TAGS as readonly string[]).includes(t),
    );
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => setItemDietaryTags(supabase, itemId, tags));

  revalidateTripFromPath(back);
  redirect(back);
}

export async function setItemGearAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const value = String(formData.get("is_gear")) === "true";
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => setItemGear(supabase, itemId, value));

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * "Borrowed from" — gear on loan from someone outside the trip entirely
 * (0088), independent of claims. Same read-then-forward-unchanged-fields
 * shape as setItemCategoryAction, since update_item still needs the rest of
 * the row; empty input clears it.
 */
export async function setItemBorrowedFromAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const borrowedFrom = String(formData.get("borrowed_from") ?? "").trim();
  const supabase = await requireUser();

  const back = landing(formData);
  const item = await getItem(supabase, itemId);
  if (item) {
    await tryAction(back, () =>
      updateItem(supabase, {
        item_id: itemId,
        name: item.name,
        category: item.category,
        quantity_needed: item.quantity_needed,
        notes: item.notes,
        borrowed_from: borrowedFrom,
      }),
    );
  }

  revalidateTripFromPath(back);
  redirect(back);
}

// Paste-a-URL and "remove photo" — no JS needed for either, unlike the
// upload flow (GearPhotoUpload), which calls set_my_gear_photo_for_item
// directly from the browser since a Server Action can't take the raw file
// bytes.
export async function setItemGearPhotoAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const photoUrl = String(formData.get("photo_url") ?? "").trim() || null;
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => setMyGearPhotoForItem(supabase, itemId, null, photoUrl));

  revalidateTripFromPath(back);
  redirect(back);
}

// Paste-a-URL and "remove photo" for the item-level photo (0111) — a plain
// one-off attachment on any item, gear or not, independent of the
// gear-photo/is_gear feature above. No-JS fallback for the upload flow
// (ItemPhotoUpload), which calls set_item_photo directly from the browser.
export async function setItemPhotoAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const photoUrl = String(formData.get("photo_url") ?? "").trim() || null;
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => setItemPhoto(supabase, itemId, null, photoUrl));

  revalidateTripFromPath(back);
  redirect(back);
}

// A rejected paste can be hundreds of lines — too long to round-trip through
// a ?error= query param without risking the server's own request-header size
// limit, and too long for a single cookie too: browsers cap an individual
// cookie around 4096 bytes and silently drop anything over that (confirmed
// live — a ~15KB encoded paste never reached the browser at all). Cap what's
// stashed to a byte budget comfortably under that limit, trimmed at a line
// boundary so a truncated paste still parses as whole items rather than a
// cut-off fragment.
const STASH_BYTE_BUDGET = 3500;

function truncateForCookie(raw: string): { value: string; truncated: boolean } {
  if (encodeURIComponent(raw).length <= STASH_BYTE_BUDGET) {
    return { value: raw, truncated: false };
  }
  const lines = raw.split("\n");
  let acc = "";
  for (const line of lines) {
    const candidate = acc ? `${acc}\n${line}` : line;
    if (encodeURIComponent(candidate).length > STASH_BYTE_BUDGET) break;
    acc = candidate;
  }
  return { value: acc, truncated: true };
}

async function stashPastedForRetry(base: string, raw: string) {
  const { value, truncated } = truncateForCookie(raw);
  const jar = await cookies();
  const path = `${base}/import`;
  jar.set("import_pasted", value, { maxAge: 300, path });
  if (truncated) {
    jar.set("import_pasted_truncated", "1", { maxAge: 300, path });
  }
}

export async function importItemsAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  const base = `/trips/${tripId}/lists/${listId}`;
  const raw = String(formData.get("pasted") ?? "");
  const { rows, skipped } = parseImport(raw);

  // A pasted spreadsheet selection usually brings its header row along.
  const cleaned = rows.filter((r, i) => !(i === 0 && looksLikeHeader(r)));

  if (cleaned.length === 0) {
    await stashPastedForRetry(base, raw);
    redirect(`${base}/import?error=${encodeURIComponent("Nothing to import — paste at least one line.")}`);
  }
  if (cleaned.length > 500) {
    await stashPastedForRetry(base, raw);
    redirect(
      `${base}/import?error=${encodeURIComponent(`That's ${cleaned.length} lines — 500 at a time is the limit.`)}`,
    );
  }

  let added: number;
  try {
    added = await importItems(supabase, listId, cleaned);
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    await stashPastedForRetry(base, raw);
    const message = err instanceof Error ? err.message : "Import failed";
    redirect(`${base}/import?error=${encodeURIComponent(message)}`);
  }

  const note =
    skipped > 0
      ? `Added ${added} items · ${skipped} blank line${skipped === 1 ? "" : "s"} skipped`
      : `Added ${added} item${added === 1 ? "" : "s"}`;
  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(`${base}?imported=${encodeURIComponent(note)}`);
}

/**
 * Fill this list from a starter template. Offered on an empty list because
 * that's the screen a new trip actually lands on — create_trip makes a
 * "Packing" list, so the Lists tab redirects past itself and /lists/new is
 * never seen.
 */
export async function applyTemplateToListAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const templateId = String(formData.get("template_id") ?? "").trim();
  const supabase = await requireUser();

  // Which template items were ticked in the preview. Empty means the no-JS
  // fallback (all checkboxes submit) or all-selected — either way the data fn
  // treats an empty list as "every item".
  const itemIds = formData.getAll("item_ids").map(String);

  const base = `/trips/${tripId}/lists/${listId}`;
  if (!templateId) redirect(base);

  let added: number;
  let merged: number;
  try {
    ({ added, merged } = await applyTemplateToList(
      supabase,
      listId,
      templateId,
      itemIds,
    ));
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message = err instanceof Error ? err.message : "Couldn't add those";
    redirect(`${base}?error=${encodeURIComponent(message)}`);
  }

  const parts = [];
  if (added > 0) parts.push(`Added ${added} item${added === 1 ? "" : "s"}`);
  if (merged > 0) {
    parts.push(
      `topped up the quantity on ${merged} you already had`,
    );
  }
  const message =
    parts.length > 0
      ? `${parts.join(", ")} — change anything you like`
      : "Nothing new — you already had all of these";

  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(`${base}?imported=${encodeURIComponent(message)}`);
}

export async function moveItemAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const direction = String(formData.get("direction")) === "up" ? "up" : "down";
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => moveItem(supabase, itemId, direction));

  redirect(back);
}

/** Whose stuff it is — distinct from who's bringing it. */
export async function setItemForAction(formData: FormData) {
  const itemId = String(formData.get("item_id"));
  const memberId = String(formData.get("for_member_id") ?? "").trim() || null;
  const supabase = await requireUser();

  const back = landing(formData);
  await tryAction(back, () => setItemFor(supabase, itemId, memberId));

  revalidateTripFromPath(back);
  redirect(back);
}

/**
 * Multi-select edits. The checkboxes and the action buttons live in one
 * plain form, so this works with no JavaScript: each button carries the
 * action it performs.
 */
export async function bulkUpdateItemsAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  const itemIds = formData.getAll("item_ids").map(String).filter(Boolean);
  const back = String(formData.get("return_to") ?? "").trim() ||
    `/trips/${tripId}/lists/${listId}`;

  if (itemIds.length === 0) {
    redirect(
      `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent("Tick a few items first.")}`,
    );
  }

  // Buttons submit "action:value" so one form can offer several verbs.
  const [action, ...rest] = String(formData.get("bulk") ?? "").split(":");
  const value = rest.join(":") || null;

  const allowed: BulkAction[] = [
    "status",
    "category",
    "pack_last",
    "charge",
    "for_member",
    "delete",
  ];
  if (!allowed.includes(action as BulkAction)) {
    redirect(back);
  }

  // "Set category" takes its value from the text field beside it.
  const resolved =
    action === "category" ? String(formData.get("bulk_category") ?? "") : value;

  let count = 0;
  await tryAction(back, async () => {
    count = await bulkUpdateItems(
      supabase,
      itemIds,
      action as BulkAction,
      resolved,
    );
  });

  // Same Router-Cache reasoning as deleteItemAction — a bulk edit (delete
  // especially, since there's no optimistic client dispatch for it) must
  // bust the trip layout's cached TripStoreProvider state or the change
  // stays invisible in the client store until a real reload.
  revalidatePath(`/trips/${tripId}`, "layout");

  const note = `${count} item${count === 1 ? "" : "s"} updated`;
  redirect(`${back}${back.includes("?") ? "&" : "?"}imported=${encodeURIComponent(note)}`);
}

/**
 * The bulk bar's Delete button lands here instead of bulkUpdateItemsAction —
 * deleting several items at once is the one bulk edit that isn't reversible
 * by ticking the same items and picking a different verb, so it gets the
 * same confirm-before-you-lose-it step as deleting a whole list.
 *
 * The ticked ids ride in the confirm screen's own URL rather than a
 * server-side store: nothing to expire, nothing to clean up, and the app's
 * own bulk-edit cap (500 items) keeps the query string well within what
 * browsers and this server accept.
 */
export async function confirmBulkDeleteAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const itemIds = formData.getAll("item_ids").map(String).filter(Boolean);
  const back = String(formData.get("return_to") ?? "").trim() ||
    `/trips/${tripId}/lists/${listId}`;

  if (itemIds.length === 0) {
    redirect(
      `${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent("Tick a few items first.")}`,
    );
  }

  redirect(
    `${back}${back.includes("?") ? "&" : "?"}confirm=bulk-delete&items=${itemIds.join(",")}`,
  );
}

/**
 * Move a list between Everyone / a household / Just me. Going *to* personal is
 * safe (things disappear); going *from* it exposes everything at once, so the
 * form behind this puts a confirm step in front of that direction.
 */
export async function setListScopeAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  const scope = String(formData.get("scope") ?? "everyone").trim();
  const personal = scope === "personal";
  const subgroupId = personal || scope === "everyone" ? null : scope;

  const back = `/trips/${tripId}/lists/${listId}`;
  await tryAction(back, () =>
    setListScope(
      supabase,
      listId,
      personal ? "personal" : subgroupId ? "household" : "everyone",
      subgroupId,
    ),
  );

  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}

/**
 * Rename a list — the non-solo counterpart to renameTripAction's title
 * pencil. Unlike a trip's name, a list's name has no derived fallback, so an
 * empty submission is a validation error rather than a "go back to auto" case.
 */
export async function renameListAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  const back =
    String(formData.get("return_to") ?? "").trim() ||
    `/trips/${tripId}/lists/${listId}`;

  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    redirect(
      `${back}${back.includes("?") ? "&" : "?"}error=` +
        encodeURIComponent("Give it a name."),
    );
  }

  await tryAction(back, () => setListName(supabase, listId, name));

  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}

export async function deleteListAction(formData: FormData) {
  const tripId = String(formData.get("trip_id"));
  const listId = String(formData.get("list_id"));
  const supabase = await requireUser();

  const back = `/trips/${tripId}`;
  await tryAction(back, () => deleteList(supabase, listId));

  revalidatePath(`/trips/${tripId}`, "layout");
  redirect(back);
}
