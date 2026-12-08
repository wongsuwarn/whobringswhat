"use client";

import { useRef, useState, useSyncExternalStore } from "react";

const CODE_LENGTH = 5;
/** "AB321" shape — two letters then three digits (AGENTS.md, "A second door"). */
const CODE_PLACEHOLDER = ["A", "B", "3", "2", "1"];

/**
 * Both inputs below share this: the example characters are a *format hint*,
 * replaced the moment you type, not content — so at full `text-faint` (5.79:1
 * on the white field, the AA-on-body-text value) they read almost like a
 * typed value in this large semibold mono. Lightened deliberately, and the
 * format itself never depends on them: each box carries its own aria-label
 * and "Two letters, three numbers." sits visibly right above the row.
 */
const PLACEHOLDER_TONE = "placeholder:font-normal placeholder:text-faint/65";

/**
 * The empty-dashboard "have a code?" entry point — for someone who signed up
 * without an invite link, so the trip link isn't an option they have. Submits
 * a plain GET to /join?code=..., exactly like join/page.tsx's own CodeForm,
 * which does the real preview/sign-in/rate-limiting work; this is just
 * another way to type the same five characters in.
 *
 * Renders the same single text input as CodeForm by default — that's what
 * works with JavaScript off. Once mounted, it swaps to an OTP-style box per
 * character (auto-advance, backspace-back, paste-splits-across-boxes) and
 * mirrors the typed value into the one hidden `code` field the form actually
 * submits, so the enhancement never changes what gets sent.
 */
export function InviteCodeEntry() {
  // False until this has actually mounted on the client — the window
  // between "React ran for the first time" and "hydration finished
  // attaching event handlers", same pattern as TripStoreProvider's `ready`.
  // useSyncExternalStore (rather than useEffect + setState) avoids a
  // hydration mismatch: server snapshot false, client snapshot true, React
  // reconciles the difference itself.
  const enhanced = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [chars, setChars] = useState<string[]>(() => Array(CODE_LENGTH).fill(""));
  const boxRefs = useRef<(HTMLInputElement | null)[]>([]);

  const code = chars.join("");

  function setChar(index: number, value: string) {
    const clean = value.replace(/[^a-zA-Z0-9]/g, "").slice(-1).toUpperCase();
    setChars((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    if (clean && index < CODE_LENGTH - 1) {
      boxRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !chars[index] && index > 0) {
      boxRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData
      .getData("text")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(0, CODE_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    const next = Array(CODE_LENGTH).fill("");
    for (let i = 0; i < pasted.length; i++) next[i] = pasted[i];
    setChars(next);
    boxRefs.current[Math.min(pasted.length, CODE_LENGTH - 1)]?.focus();
  }

  return (
    <form method="get" action="/join" className="mt-2 flex items-center gap-2">
      {enhanced ? (
        <div className="flex gap-1.5" role="group" aria-label="Invite code">
          {chars.map((c, i) => (
            <input
              key={i}
              ref={(el) => {
                boxRefs.current[i] = el;
              }}
              value={c}
              onChange={(e) => setChar(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              onPaste={handlePaste}
              onFocus={(e) => e.target.select()}
              maxLength={1}
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder={CODE_PLACEHOLDER[i]}
              aria-label={`Character ${i + 1} of invite code`}
              className={`h-11 w-9 rounded-lg border border-hairline-strong bg-surface text-center font-mono text-[17px] font-semibold uppercase text-ink ${PLACEHOLDER_TONE} focus:border-pine focus:outline-none`}
            />
          ))}
          <input type="hidden" name="code" value={code} />
        </div>
      ) : (
        <input
          name="code"
          required
          maxLength={12}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Invite code"
          placeholder="AB321"
          className={`min-w-0 flex-1 rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 font-mono text-[17px] font-semibold uppercase tracking-[0.18em] text-ink placeholder:tracking-normal ${PLACEHOLDER_TONE} focus:border-pine focus:outline-none`}
        />
      )}
      <button
        type="submit"
        className="shrink-0 rounded-full bg-pine px-5 py-2.5 text-[14.5px] font-semibold text-white transition-colors hover:bg-pine-deep"
      >
        Go
      </button>
    </form>
  );
}
