import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyGear, getMyPersonKey } from "@/lib/data/gear";
import { MY_GEAR_DESTINATION } from "@/lib/navigation";
import { ArrowLeftIcon } from "@/components/icons";
import { GearEditForms } from "@/components/GearEditForms";
import { setMyGearPhotoAction, updateMyGearAction } from "../../actions";

export default async function EditGearPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/gear/${id}/edit`)}`);

  const [gear, myPersonKey] = await Promise.all([
    getMyGear(supabase),
    getMyPersonKey(supabase),
  ]);
  const item = gear.find((g) => g.id === id);
  if (!item) notFound();

  const photoUrl = item.photo_path
    ? supabase.storage.from("gear-photos").getPublicUrl(item.photo_path).data.publicUrl
    : item.photo_url;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-lg px-6 py-12"
    >
      <Link
        href="/gear"
        className="stencil inline-flex items-center gap-1 text-faint transition-colors hover:text-ink"
      >
        <ArrowLeftIcon className="h-4 w-4" /> {MY_GEAR_DESTINATION.label}
      </Link>

      <h1 className="mt-2 text-[26px] font-bold text-ink">
        Edit gear
      </h1>

      {error && (
        <p className="mt-4 bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      <GearEditForms
        itemId={item.id}
        myPersonKey={myPersonKey}
        currentPhotoPath={item.photo_path}
        photoUrl={photoUrl}
        initialName={item.name}
        initialCategory={item.category ?? ""}
        setMyGearPhotoAction={setMyGearPhotoAction}
        updateMyGearAction={updateMyGearAction}
      />
    </main>
  );
}
