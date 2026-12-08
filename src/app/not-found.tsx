import { MissingPage } from "@/components/MissingPage";

/**
 * The branded 404. People land here from a mistyped URL, a deleted trip, or
 * a trip they're not a member of — RLS returns nothing for all three, and we
 * can't tell them apart, so the copy owns that honestly instead of guessing.
 */
export default function NotFound() {
  return (
    <MissingPage
      title={<>There&apos;s nothing here</>}
      homeLabel={<>Your events</>}
    >
      The address may have been mistyped, the trip or event or list may have
      been deleted — or it belongs to one you&apos;re not on. Everything you
      can see is on your events page.
    </MissingPage>
  );
}
