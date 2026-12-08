import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * The pause before something irreversible.
 *
 * URL-driven like the item sheet (`?confirm=…`) rather than client state, so
 * it works with no JavaScript, survives a refresh, and can't get stuck open.
 * The backdrop and Cancel both just navigate back to `cancelHref`.
 *
 * The point of this dialog is not "are you sure?" — it's telling you what you
 * are about to lose, in specifics, so `consequences` should be counted facts
 * ("14 items and 6 claims"), never a generic warning.
 */
export function ConfirmDialog({
  title,
  consequences,
  confirmLabel,
  cancelHref,
  action,
  children,
}: {
  title: string;
  /** What actually disappears, counted. */
  consequences: React.ReactNode;
  confirmLabel: string;
  cancelHref: string;
  action: (formData: FormData) => Promise<void>;
  /** Hidden inputs the action needs. */
  children: React.ReactNode;
}) {
  return (
    <>
      <Link
        href={cancelHref}
        aria-label="Cancel"
        className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[1px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        /* Kit List: same treatment as ItemSheet — the radius is already
           gone via --radius-2xl; the border goes to the strong rule so the
           panel's edge reads as a drawn line rather than a card seam. The
           shadow STAYS — the Kit List bans shadows on things sitting in the
           page's own flow, and an overlay isn't one. */
        className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2.5rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-hairline-strong bg-surface p-5 shadow-[0_18px_40px_rgba(32,40,45,0.24)]"
      >
        {/* 24px, the same Hanken working-heading step as ItemSheet. */}
        <h2
          id="confirm-title"
          className="text-[24px] font-bold leading-tight text-ink"
        >
          {title}
        </h2>

        <div className="mt-2 text-[13.5px] leading-relaxed text-muted">
          {consequences}
        </div>

        <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-[12.5px] font-medium text-danger">
          This can&apos;t be undone.
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          {/* Cancel is focused first: the safe option should be the one a
              stray Return keypress hits. */}
          <Link
            href={cancelHref}
            autoFocus
            className="rounded-lg border border-hairline-strong px-4 py-2.5 text-[14px] font-medium text-ink transition-colors hover:border-pine hover:text-pine"
          >
            Cancel
          </Link>
          <form action={action} className="flex">
            {children}
            <SubmitButton className="rounded-lg bg-danger px-4 py-2.5 text-[14px] font-semibold text-white hover:opacity-90">
              {confirmLabel}
            </SubmitButton>
          </form>
        </div>
      </div>
    </>
  );
}
