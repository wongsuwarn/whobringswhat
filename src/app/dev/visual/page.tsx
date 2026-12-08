/**
 * SCRATCH — visual-regression POC harness. Not shipped.
 *
 * Renders the ItemRow state matrix as ONE vertical stack (which is the only
 * shape that can catch #200-style row-to-row alignment drift) plus the
 * quick-add form (#199). No Supabase, no auth, no live data.
 */
import { AddItemForm } from "@/components/AddItemForm";
import { ItemRow } from "@/components/ItemRow";
import { TripStoreProvider } from "@/components/TripStoreProvider";
import { vocab } from "@/lib/vocab";
import { FIXTURE_LIST, ITEMS, MEMBERS } from "./fixture";

export const dynamic = "force-static";

export default function VisualHarness() {
  const v = vocab("trip");
  const self = {
    id: MEMBERS.you.id,
    display_name: MEMBERS.you.display_name,
    avatar_color: null,
  };

  return (
    <TripStoreProvider
      initial={{
        tripId: "trip-0001",
        lists: [FIXTURE_LIST],
        threads: new Map(),
        selfMemberId: MEMBERS.you.id,
      }}
    >
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-3xl px-4 py-8"
      >
        <h1 className="text-2xl font-bold">Visual harness</h1>

        {/* --- #199's surface: the quick-add form ------------------- */}
        <section data-testid="vh-add-item" className="mt-6">
          <AddItemForm
            tripId="trip-0001"
            listId={FIXTURE_LIST.id}
            returnTo="/dev/visual"
            usedCategories={["Kit", "Food", "Kitchen"]}
            isGroupTrip
            currentMemberId={MEMBERS.you.id}
          />
        </section>

        {/* --- #200's surface: a real stack of rows ----------------- */}
        <section data-testid="vh-item-rows" className="mt-8">
          <ul className="border-t-2 border-t-ink border-b border-b-hairline-strong bg-surface">
            {ITEMS.map(({ item }) => (
              <ItemRow
                key={item.id}
                item={item}
                currentMemberId={MEMBERS.you.id}
                currentMember={self}
                showGroupInfo
                groupMode="category"
                canWrite
                returnTo="/dev/visual"
                vocab={v}
              />
            ))}
          </ul>
        </section>

        {/* Same rows, solo vocabulary — the progressive-disclosure half. */}
        <section data-testid="vh-item-rows-solo" className="mt-8">
          <ul className="border-t-2 border-t-ink border-b border-b-hairline-strong bg-surface">
            {ITEMS.map(({ item }) => (
              <ItemRow
                key={item.id}
                item={item}
                currentMemberId={MEMBERS.you.id}
                currentMember={self}
                showGroupInfo={false}
                canWrite
                returnTo="/dev/visual"
                vocab={v}
              />
            ))}
          </ul>
        </section>
      </main>
    </TripStoreProvider>
  );
}
