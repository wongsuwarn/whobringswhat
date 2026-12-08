import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListSubtitleLive } from "@/components/ListSubtitleLive";
import { TripStoreProvider } from "@/components/TripStoreProvider";
import type { ItemStatus, ItemWithClaims, ListWithItems } from "@/types/models";

const T = "2026-01-01T12:00:00.000Z";
const LIST_ID = "list-render-boundary";
const MEMBER_ID = "member-render-boundary";

function item(id: string, status: ItemStatus): ItemWithClaims {
  return {
    id,
    list_id: LIST_ID,
    name: `Item ${id}`,
    category: null,
    quantity_needed: 1,
    notes: null,
    status,
    to_buy: false,
    charge_state: null,
    pack_last: false,
    for_member_id: null,
    is_gear: false,
    sort_order: 0,
    meal_id: null,
    created_by: MEMBER_ID,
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
    claims:
      status === "packed"
        ? [
            {
              id: `claim-${id}`,
              item_id: id,
              trip_member_id: MEMBER_ID,
              quantity_claimed: 1,
              kind: "assigned",
              returned_at: null,
              created_at: T,
              updated_at: T,
              provisional: false,
              member: {
                id: MEMBER_ID,
                display_name: "Solo Tester",
                avatar_color: null,
              },
            },
          ]
        : [],
    gear_photo_url: null,
    gear_photo_path: null,
  };
}

function renderListSubtitle(
  items: ItemWithClaims[],
  {
    isGroupTrip = false,
    soloChecklist = true,
  }: { isGroupTrip?: boolean; soloChecklist?: boolean } = {},
): string {
  const list: ListWithItems = {
    id: LIST_ID,
    trip_id: "trip-render-boundary",
    name: "Packing",
    kind: "packing",
    sort_order: 0,
    forked_from_template_id: null,
    subgroup_id: null,
    owner_member_id: null,
    created_at: T,
    items,
  };

  const subtitle = createElement(ListSubtitleLive, {
    listId: LIST_ID,
    serverItems: items,
    soloChecklist,
    soloSubline: "Mon 10 – Wed 12 Aug",
    soloProvisional: false,
    soloLeaveLabel: null,
    soloPhase: "upcoming",
    isShopping: false,
    packedAdj: "packed",
    directionsHref: null,
    scopeLabel: isGroupTrip ? "Everyone" : null,
    canWrite: true,
    isGroupTrip,
    scopeHref: "/scope",
    isPersonal: false,
  });

  return renderToStaticMarkup(
    createElement(
      TripStoreProvider,
      {
        initial: {
          tripId: list.trip_id,
          lists: [list],
          threads: new Map(),
          selfMemberId: MEMBER_ID,
        },
      } as ComponentProps<typeof TripStoreProvider>,
      subtitle,
    ),
  );
}

describe("ListSubtitleLive completion acknowledgement", () => {
  it("renders exactly once on the completed solo-list path", () => {
    const html = renderListSubtitle([
      item("one", "packed"),
      item("two", "packed"),
    ]);

    expect(html).toContain("2 / 2 packed");
    expect(html.match(/All packed\./g)).toHaveLength(1);
  });

  it("does not render for partial or empty solo lists", () => {
    const partial = renderListSubtitle([
      item("one", "packed"),
      item("two", "claimed"),
    ]);
    const empty = renderListSubtitle([]);

    expect(partial).toContain("1 / 2 packed");
    expect(partial).not.toContain("All packed.");
    expect(empty).not.toContain("All packed.");
  });

  it("does not render for a complete group list", () => {
    const html = renderListSubtitle(
      [item("one", "packed"), item("two", "packed")],
      { isGroupTrip: true, soloChecklist: false },
    );

    expect(html).toContain("2 / 2 covered");
    expect(html).not.toContain("All packed.");
  });
});
