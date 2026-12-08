import { NewDinnerForm } from "@/components/NewDinnerForm";
import { createClient } from "@/lib/supabase/server";
import { createDinnerAction } from "./actions";

export type DinnerFormParams = {
  error?: string;
  idea?: string;
  venue?: string;
  start_date?: string;
  start_time?: string;
  max_headcount?: string;
  venue_notes?: string;
  oven_count?: string;
  display_name?: string;
};

/**
 * The create-dinner form. Rendered at the public `/dinners/new` route and,
 * for anyone still holding the old link, at `/trips/new?kind=dinner`.
 */
export async function NewDinnerScreen({ params }: { params: DinnerFormParams }) {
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
      className="dinner mx-auto w-full max-w-lg px-6 py-12"
    >
      <NewDinnerForm
        error={params.error}
        action={createDinnerAction}
        defaultDisplayName={defaultDisplayName}
        defaults={{
          idea: params.idea,
          venue: params.venue,
          start_date: params.start_date,
          start_time: params.start_time,
          max_headcount: params.max_headcount,
          venue_notes: params.venue_notes,
          oven_count: params.oven_count,
          display_name: params.display_name,
        }}
      />
    </main>
  );
}
