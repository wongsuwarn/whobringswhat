import { useSyncExternalStore } from "react";

/**
 * Shared by every share/copy control (`InviteLink`, `ShareDigestButton`) so
 * the copy-fallback and feature-detection logic exists once.
 *
 * `navigator.clipboard` only exists in a secure context (HTTPS / localhost),
 * so over a plain-HTTP address (e.g. a dev box on a LAN/Tailscale IP) it's
 * undefined and a bare writeText throws and silently does nothing. This
 * synchronous hidden-textarea `execCommand("copy")` fallback does work there
 * from a click — but only run it inline in the gesture (no `await` before
 * it, or the browser no longer treats it as user-initiated).
 */
export function execCommandCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const noSubscription = () => () => {};

/**
 * Capability, not a subscription — it never changes after load, so this
 * only needs a snapshot getter. useSyncExternalStore (over useState +
 * useEffect) gives the correct client answer on first paint with no
 * hydration mismatch, same as connectivity detection in OfflineProvider.
 */
export function useCanShare(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => typeof navigator.share === "function",
    () => false,
  );
}

/** Copies `text`, trying the async Clipboard API first, then the fallback. */
export function copyText(text: string, onSuccess: () => void) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(onSuccess, () => {
      if (execCommandCopy(text)) onSuccess();
    });
    return;
  }
  if (execCommandCopy(text)) onSuccess();
}
