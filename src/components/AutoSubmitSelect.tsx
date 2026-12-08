"use client";

/**
 * A <select> that submits its own form on change, so picking a new value
 * doesn't require a separate button click to actually persist — a plain
 * select next to a submit button can otherwise display a choice the user
 * never committed (nothing distinguishes "selected" from "saved," and a
 * <select> has no Enter-to-submit fallback the way a text input does).
 * With JS off or before hydration this renders as an ordinary select; the
 * form's own submit button remains the way to save.
 */
export function AutoSubmitSelect({
  className,
  onChange,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={className}
      onChange={(e) => {
        onChange?.(e);
        e.currentTarget.form?.requestSubmit();
      }}
      {...rest}
    />
  );
}
