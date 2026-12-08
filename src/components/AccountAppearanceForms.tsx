"use client";

import { useRef, useState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { PERSON_COLORS, PERSON_COLOR_NAMES } from "@/lib/avatar";
import { UMBRELLA_NOUN } from "@/lib/vocab";

/**
 * The preferred-name form and the colour-swatch row on `/account` share one
 * card. The swatches are instant-submit buttons (clicking one already saves
 * that colour on the spot), so — unlike the gear-edit forms this mirrors —
 * only one direction needs protecting: a name typed but not yet saved must
 * survive a swatch tap. The colour form carries the live name along as a
 * hidden field, and `setMyColorAction` resaves it when present. Without
 * JavaScript the hidden field just carries the persisted name — no live
 * mirroring, same as before this fix.
 */
export function AccountAppearanceForms({
  initialPreferredName,
  myColor,
  showColorRow,
  setPreferredNameAction,
  setMyColorAction,
}: {
  initialPreferredName: string;
  myColor: string | null;
  showColorRow: boolean;
  setPreferredNameAction: (formData: FormData) => Promise<void>;
  setMyColorAction: (formData: FormData) => Promise<void>;
}) {
  const [preferredName, setPreferredName] = useState(initialPreferredName);
  const lastCommittedNameRef = useRef(initialPreferredName);
  const nameFormRef = useRef<HTMLFormElement>(null);
  // Set by a capture-phase pointerdown on a submit button, which always
  // fires before the blur that same press triggers on the input — a more
  // reliable signal than FocusEvent.relatedTarget, which some engines
  // leave null for a mouse-down that doesn't move focus onto the button.
  const pointerHeadingToSubmitRef = useRef(false);

  // Blur-commit is a JS-on enhancement layered on top of the plain Save
  // button, which keeps working unchanged (including with JS off). Skip it
  // when focus is moving to any other submit control on the page — the Save
  // button's own click already submits this form, and a swatch's click
  // already carries the live name along via its hidden field (see the
  // component doc above) — auto-submitting here too would race a second,
  // redundant navigation against that control's own submit.
  function handlePointerDownCapture(e: React.PointerEvent) {
    pointerHeadingToSubmitRef.current =
      e.target instanceof Element && !!e.target.closest('button[type="submit"]');
  }

  function handleNameBlur(e: React.FocusEvent<HTMLInputElement>) {
    const related = e.relatedTarget;
    const relatedIsSubmit =
      related instanceof HTMLButtonElement && related.type === "submit";
    const pointerHeadingToSubmit = pointerHeadingToSubmitRef.current;
    pointerHeadingToSubmitRef.current = false;
    if (relatedIsSubmit || pointerHeadingToSubmit) return;

    if (preferredName === lastCommittedNameRef.current) return;
    lastCommittedNameRef.current = preferredName;
    nameFormRef.current?.requestSubmit();
  }

  return (
    <div onPointerDownCapture={handlePointerDownCapture}>
      <form
        ref={nameFormRef}
        action={setPreferredNameAction}
        className="mt-3 flex items-end gap-2"
      >
        <label className="flex flex-col gap-1 text-[12.5px] font-medium text-muted">
          What should we call you?
          <input
            name="preferred_name"
            value={preferredName}
            onChange={(e) => setPreferredName(e.target.value)}
            onBlur={handleNameBlur}
            placeholder="Your name"
            className="w-56 rounded-lg border border-hairline-strong bg-surface px-2.5 py-1.5 text-[13.5px] text-ink placeholder:text-faint focus:border-pine focus:outline-none"
          />
        </label>
        <SubmitButton className="rounded-lg border border-hairline-strong px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:border-pine hover:text-pine">
          Save
        </SubmitButton>
      </form>
      <p className="mt-1.5 text-[12.5px] text-faint">
        So your friends know who you are when you join something new.
        Names you&apos;re already using on existing {UMBRELLA_NOUN.toLowerCase()} stay as they are.
      </p>

      {/* No trips yet means no avatar anywhere to colour — the row would
          be a control over nothing, so it stays quietly absent. */}
      {showColorRow && (
        <form
          action={setMyColorAction}
          className="mt-4 flex flex-wrap items-center gap-1.5"
        >
          <input type="hidden" name="preferred_name" value={preferredName} />
          <span className="mr-1 text-[12.5px] font-medium text-muted">
            Your colour
          </span>
          {PERSON_COLORS.map((hex) => {
            const current = myColor === hex;
            return (
              <SubmitButton
                key={hex}
                name="color"
                value={hex}
                aria-pressed={current}
                aria-label={`Your colour: ${PERSON_COLOR_NAMES[hex]}${current ? " (current)" : ""}`}
                title={PERSON_COLOR_NAMES[hex]}
                className={`h-[18px] w-[18px] rounded-full ${
                  current
                    ? "ring-2 ring-ink/50 ring-offset-1"
                    : "hover:ring-2 hover:ring-hairline-strong hover:ring-offset-1"
                }`}
                style={{ backgroundColor: hex }}
              />
            );
          })}
          {myColor && (
            <SubmitButton
              name="color"
              value=""
              className="text-[12.5px] font-medium text-muted transition-colors hover:text-pine"
            >
              Default
            </SubmitButton>
          )}
        </form>
      )}
    </div>
  );
}
