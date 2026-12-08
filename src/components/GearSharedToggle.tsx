"use client";

import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { EyeIcon, EyeOffIcon } from "@/components/icons";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * Optimistic wrapper around the Gear page's single "shared with crew" eye
 * toggle. `/gear` isn't a trip page (no `TripStoreProvider` above it), so
 * this can't reuse `EnhancedForm` (trip-store-scoped, see AGENTS.md) — it's
 * a small self-contained copy of the same shape, scoped to just this one
 * control:
 * - JS off: React never attaches the handler, so the browser does the plain
 *   POST the markup already describes, unchanged.
 * - JS on: paint the flipped eye immediately, dispatch `set_my_gear_shared`
 *   on the user's own session, and only fall through to the real POST (via
 *   `requestSubmit()`) if that RPC fails.
 */
export function GearSharedToggle({
  id,
  shared,
  action,
}: {
  id: string;
  shared: boolean;
  action: (formData: FormData) => void | Promise<void>;
}) {
  const [optimisticShared, setOptimisticShared] = useState(shared);
  // Same reason as `EnhancedForm`'s bypassRef: `form.requestSubmit()` on
  // failure re-fires this same `onSubmit` handler, so without this the
  // fallback POST would be re-intercepted and retried forever.
  const bypassRef = useRef(false);

  return (
    <form
      action={action}
      className="flex"
      onSubmit={(e) => {
        if (bypassRef.current) {
          bypassRef.current = false;
          return;
        }
        e.preventDefault();
        const form = e.currentTarget;
        const next = !optimisticShared;
        setOptimisticShared(next);
        const supabase = createClient();
        supabase
          .rpc("set_my_gear_shared", { p_person_gear_id: id, p_shared: next })
          .then(({ error }) => {
            if (error) {
              setOptimisticShared(!next);
              // React hasn't committed the rollback to the DOM yet at this
              // point, so the hidden `shared` input — whose value is driven
              // by the still-optimistic state — would submit the wrong
              // direction. Force it back to what this click actually meant.
              const field = form.elements.namedItem("shared");
              if (field instanceof HTMLInputElement) field.value = next.toString();
              bypassRef.current = true;
              form.requestSubmit();
            }
          });
      }}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="shared" value={(!optimisticShared).toString()} />
      <SubmitButton
        aria-label={optimisticShared ? "Hide from your crew" : "Show to your crew"}
        title={optimisticShared ? "Shown to your crew" : "Show to your crew"}
        className={`-m-1 p-1 transition-colors ${
          optimisticShared ? "text-pine hover:text-pine-deep" : "text-hairline-strong hover:text-faint"
        }`}
      >
        {optimisticShared ? (
          <EyeIcon className="h-4 w-4" />
        ) : (
          <EyeOffIcon className="h-4 w-4" />
        )}
      </SubmitButton>
    </form>
  );
}
