"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.8;

// A filename component, not a security boundary (the delete-scoped RLS
// policy checks the item id folder segment, not this) — crypto.randomUUID()
// needs a secure context and this app is deliberately also tested over a
// plain-HTTP Tailscale IP (see AGENTS.md), so don't depend on it here.
function randomId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function CameraIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M7.5 5.5l.9-1.35a1 1 0 01.83-.45h1.54a1 1 0 01.83.45l.9 1.35H16A1.5 1.5 0 0117.5 7v7A1.5 1.5 0 0116 15.5H4A1.5 1.5 0 012.5 14V7A1.5 1.5 0 014 5.5h3.5z" />
      <circle cx="10" cy="10.5" r="2.75" />
    </svg>
  );
}

function resizeToJpeg(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Couldn't process that image"));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't process that image"))),
        "image/jpeg",
        JPEG_QUALITY,
      );
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error("Couldn't read that image"));
    img.src = URL.createObjectURL(file);
  });
}

/**
 * A plain one-off photo on any item, gear or not — identifying which
 * brand of sunscreen, what the borrowed cooler looks like. Deliberately
 * NOT a prop variant of GearPhotoUpload: that component's itemId/
 * personGearId/personKey branching exists to pick between two
 * person_gear-shaped RPCs, which has nothing to do with this feature.
 * The resize/upload/orphan-cleanup shape is genuinely shared, so it's
 * copied here rather than parameterizing the gear component further.
 * Same client-island reasoning: a Server Action's body cap can't take a
 * typical phone photo, so this uploads straight from the browser with the
 * user's own session.
 */
export function ItemPhotoUpload({
  itemId,
  currentPhotoPath,
  photoUrl,
}: {
  itemId: string;
  currentPhotoPath: string | null;
  photoUrl: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusy(true);
    setError(null);
    try {
      const blob = await resizeToJpeg(file);
      const supabase = createClient();
      const path = `item/${itemId}/${randomId()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from("gear-photos")
        .upload(path, blob, { contentType: "image/jpeg" });
      if (uploadError) throw uploadError;

      const { error: rpcError } = await supabase.rpc("set_item_photo", {
        p_item_id: itemId,
        p_photo_path: path,
        p_photo_url: null,
      });
      if (rpcError) throw rpcError;

      if (currentPhotoPath && currentPhotoPath !== path) {
        // Best-effort — an orphaned file is harmless, never worth blocking
        // or surfacing an error over a save that already succeeded.
        await supabase.storage.from("gear-photos").remove([currentPhotoPath]);
      }

      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't upload — try again");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        aria-label={photoUrl ? "Replace photo" : "Add a photo"}
        className={`relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border transition-colors disabled:pointer-events-none disabled:opacity-45 ${
          photoUrl
            ? "border-hairline"
            : "border-dashed border-hairline-strong text-faint hover:border-pine hover:text-pine"
        }`}
      >
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        {busy ? (
          <span
            className={`relative text-[11px] ${
              photoUrl ? "rounded bg-ink/60 px-1.5 py-0.5 text-white" : ""
            }`}
          >
            Uploading…
          </span>
        ) : (
          !photoUrl && <CameraIcon className="relative h-6 w-6" />
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleChange}
        className="hidden"
      />
      {error && <p className="text-[12px] text-danger">{error}</p>}
    </div>
  );
}
