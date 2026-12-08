import { NewDinnerScreen } from "@/app/trips/new/dinner-screen";

/**
 * Public URL for starting a dinner. The form renders here — this is not a
 * redirect to `/trips/new?kind=dinner`, so the address bar stays put,
 * including after a validation error bounces back.
 */
export default async function NewDinnerPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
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
  return <NewDinnerScreen params={params} />;
}
