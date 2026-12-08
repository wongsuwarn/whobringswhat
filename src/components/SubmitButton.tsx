"use client";

import { useFormStatus } from "react-dom";

/**
 * A submit button that admits it's working. Every mutation in this app is a
 * full server round-trip, and on phone latency a silent button reads as "did
 * my tap work?" — which invites the double-tap. While the form is submitting,
 * the button disables and dims; with JavaScript off it degrades to a plain
 * submit button, same as before.
 *
 * Drop-in for `<button type="submit">`: pass the same className you'd have
 * put on the plain button.
 */
export function SubmitButton({
  className,
  children,
  title,
  formAction,
  disabled,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  formAction?: (formData: FormData) => void | Promise<void>;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={`${className ?? ""} disabled:pointer-events-none disabled:opacity-45 transition-opacity`}
      disabled={pending || disabled}
      title={title}
      formAction={formAction}
      {...rest}
    >
      {children}
    </button>
  );
}
