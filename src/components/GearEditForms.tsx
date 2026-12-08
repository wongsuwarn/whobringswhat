"use client";

import { useState } from "react";
import { CategoryInput } from "@/components/CategoryInput";
import { SubmitButton } from "@/components/SubmitButton";
import { GearPhotoUpload } from "@/components/GearPhotoUpload";

/**
 * The photo-URL form and the name/category form on `/gear/[id]/edit` are two
 * separate `<form>`s (two RPCs — `set_my_gear_photo` and `update_my_gear`),
 * but they sit on the same visual card, so submitting one reads as "saving
 * this row" even though it silently drops whatever's unsaved in the other.
 * Same fix shape as `NewGatheringForm`: keep both field sets mounted and
 * live, and mirror each one's current value into the other form as a hidden
 * input, so submitting either carries the other's in-progress edit along
 * with it (the actions in `../app/gear/actions.ts` apply both RPCs when both
 * are present). Without JavaScript the hidden mirrors just carry the
 * original values — no cross-form sync, but nothing crashes or degrades below
 * today's (already form-per-RPC) behavior.
 *
 * Bundles the whole photo/name/category region of the edit-gear card (not
 * just the two forms) because the live name/category state has to reach the
 * photo-URL form, and vice versa, which only works if both live in one
 * client component.
 */
export function GearEditForms({
  itemId,
  myPersonKey,
  currentPhotoPath,
  photoUrl,
  initialName,
  initialCategory,
  setMyGearPhotoAction,
  updateMyGearAction,
}: {
  itemId: string;
  myPersonKey: string | null;
  currentPhotoPath: string | null;
  photoUrl: string | null;
  initialName: string;
  initialCategory: string;
  setMyGearPhotoAction: (formData: FormData) => Promise<void>;
  updateMyGearAction: (formData: FormData) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState(initialCategory);
  // The paste-a-URL field always starts blank — it's for entering a new URL,
  // not showing the current one (that's rendered elsewhere as a preview).
  const [photoUrlDraft, setPhotoUrlDraft] = useState("");

  return (
    <>
      <div className="mt-6 flex items-start gap-3">
        {myPersonKey ? (
          <GearPhotoUpload
            personGearId={itemId}
            personKey={myPersonKey}
            currentPhotoPath={currentPhotoPath}
            photoUrl={photoUrl}
          />
        ) : (
          photoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt=""
              className="h-20 w-20 shrink-0 rounded-lg border border-hairline object-cover"
            />
          )
        )}
        {myPersonKey && (
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <form action={setMyGearPhotoAction} className="flex items-center gap-1.5">
              <input type="hidden" name="id" value={itemId} />
              <input type="hidden" name="name" value={name} />
              <input type="hidden" name="category" value={category} />
              <input
                name="photo_url"
                value={photoUrlDraft}
                onChange={(e) => setPhotoUrlDraft(e.target.value)}
                placeholder="or paste an image URL"
                className="w-full min-w-0 rounded-lg border border-hairline-strong px-2.5 py-1.5 text-[12.5px] placeholder:text-faint focus:border-pine focus:outline-none"
              />
              <SubmitButton className="shrink-0 text-[12.5px] font-medium text-pine hover:text-pine-deep">
                Save
              </SubmitButton>
            </form>
            {photoUrl && (
              <form action={setMyGearPhotoAction} className="flex">
                <input type="hidden" name="id" value={itemId} />
                <input type="hidden" name="photo_url" value="" />
                <input type="hidden" name="name" value={name} />
                <input type="hidden" name="category" value={category} />
                <SubmitButton className="text-[12px] text-faint underline underline-offset-2 hover:text-danger">
                  Remove photo
                </SubmitButton>
              </form>
            )}
          </div>
        )}
      </div>

      <form action={updateMyGearAction} className="mt-6 flex flex-col gap-4">
        <input type="hidden" name="id" value={itemId} />
        {/* Only carried along when there's an actual in-progress paste to
            protect — an absent field (not an empty one) is what tells the
            action "don't touch the photo", since an empty string is also
            the Remove-photo form's own legitimate "clear it" signal. */}
        {photoUrlDraft && (
          <input type="hidden" name="photo_url" value={photoUrlDraft} />
        )}

        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">Name</span>
          <input
            name="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] focus:border-pine focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="stencil text-faint">Category</span>
          <CategoryInput
            used={[]}
            id="gear-edit-category-suggestions"
            defaultValue={initialCategory}
            onChange={setCategory}
            className="rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] focus:border-pine focus:outline-none"
          />
        </label>

        <div className="mt-2 flex items-center justify-between">
          <SubmitButton className="rounded-full bg-pine px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-pine-deep">
            Save
          </SubmitButton>
        </div>
      </form>
    </>
  );
}
