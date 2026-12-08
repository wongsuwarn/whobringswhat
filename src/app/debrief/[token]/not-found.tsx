import { MissingPage } from "@/components/MissingPage";

export default function DebriefTokenNotFound() {
  return (
    <MissingPage title="This recap isn't available" homeLabel="Home">
      The link may be mistyped or expired, or the trip hasn&apos;t wrapped up
      yet. Recaps appear once it&apos;s over.
    </MissingPage>
  );
}
