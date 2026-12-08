import { MissingPage } from "@/components/MissingPage";

export default function JoinTokenNotFound() {
  return (
    <MissingPage title="This link isn't valid" homeLabel="Home">
      It may have been mistyped, or it has expired. Ask whoever sent it for a
      fresh link.
    </MissingPage>
  );
}
