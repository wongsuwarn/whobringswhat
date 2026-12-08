import { NewGatheringForm } from "@/components/NewGatheringForm";
import { createTripAction } from "./actions";
import { NewDinnerScreen } from "./dinner-screen";
import { createClient } from "@/lib/supabase/server";
import type { TripKind } from "@/types/models";

export default async function NewTripPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    kind?: string;
    idea?: string;
    venue?: string;
    start_date?: string;
    start_time?: string;
    max_headcount?: string;
    venue_notes?: string;
    oven_count?: string;
    display_name?: string;
  }>;
}) {
  const params = await searchParams;
  // The public path is /dinners/new. This query still renders the same form
  // so an old link keeps working.
  if (params.kind === "dinner") {
    return <NewDinnerScreen params={params} />;
  }

  const { error, kind: kindParam } = params;
  // A deep link (?kind=event) or the no-JS tab fallback sets the initial kind;
  // from there the client form toggles it in place without losing input.
  const initialKind: TripKind = kindParam === "event" ? "event" : "trip";

  // Prefill "Your name" from the account so a returning user isn't asked cold.
  // Google sign-in populates full_name/name; leave it blank otherwise (the
  // action still falls back to the email if the field arrives empty).
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const meta = user?.user_metadata ?? {};
  const defaultDisplayName =
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    "";

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-lg px-6 py-12"
    >
      <NewGatheringForm
        initialKind={initialKind}
        error={error}
        action={createTripAction}
        defaultDisplayName={defaultDisplayName}
      />
    </main>
  );
}
