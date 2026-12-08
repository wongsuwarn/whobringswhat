import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { removeGuestRsvp, updateGuestRsvp } from "@/app/join/[token]/guest-actions";
import { SubmitButton } from "@/components/SubmitButton";
import { resolveGuestSecret } from "@/lib/data/trips";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function GuestRsvpPage({
  params,
  searchParams,
}: {
  params: Promise<{ secret: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { secret } = await params;
  const { error } = await searchParams;
  if (secret.length < 32 || secret.length > 128) notFound();
  const supabase = await createClient();
  const guest = await resolveGuestSecret(supabase, secret).catch(() => null);
  if (!guest) notFound();

  const field =
    "mt-1 block w-full rounded-lg border border-field bg-surface px-3 py-2.5 text-[16px] text-ink focus:border-pine focus:outline-none";
  const number =
    "mt-1 block w-20 rounded-lg border border-field bg-surface px-2 py-2.5 text-[16px] tabular-nums text-ink focus:border-pine focus:outline-none";
  const pill =
    "flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border border-field bg-surface px-4 text-[15px] text-ink transition-colors has-checked:border-pine has-checked:bg-pine-soft has-checked:font-medium sm:flex-none";
  const save = updateGuestRsvp.bind(null, secret, guest.share_token);
  const remove = removeGuestRsvp.bind(null, secret);

  return (
    <main className="dinner mx-auto w-full max-w-lg px-6 py-12">
      <p className="stencil text-pine">Your answer for dinner</p>
      <h1 className="mt-1 font-display text-[28px] font-semibold text-ink">{guest.dinner_name}</h1>
      <p className="mt-2 text-[15px] text-muted">
        This link is yours. Keep it if you want to change your answer from another phone.
      </p>
      {guest.linked && (
        <p className="mt-4 text-[15px] text-ink">
          This answer is on your account now.{" "}
          <Link href={`/trips/${guest.trip_id}`} className="inline-flex min-h-11 items-center text-pine underline">
            Open the dinner
          </Link>
        </p>
      )}
      {error && (
        <p className="mt-4 text-[14px] text-danger" role="alert">
          {error}
        </p>
      )}
      {!guest.linked && (
        <>
          <form
            action={save}
            className="mt-6 flex flex-col gap-4 border border-hairline-strong bg-surface px-4 pb-5 pt-3 sm:px-5"
          >
            <h2 className="border-b border-hairline pb-2 font-display text-[20px] font-medium text-ink">
              Are you coming?
            </h2>
            <label className="text-[14px] text-muted">
              Your name
              <input name="name" required defaultValue={guest.display_name} className={field} />
            </label>
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">Are you coming?</legend>
              <label className={pill}>
                <input type="radio" name="attendance" value="in" defaultChecked={guest.attendance !== "probably"} className="accent-pine" />
                We&apos;re in
              </label>
              <label className={pill}>
                <input type="radio" name="attendance" value="probably" defaultChecked={guest.attendance === "probably"} className="accent-pine" />
                Probably
              </label>
            </fieldset>
            <fieldset>
              <legend className="text-[14px] text-muted">Bringing anyone with you?</legend>
              <div className="mt-1 flex flex-wrap gap-4">
                <label className="text-[14px] text-ink">
                  Adults
                  <input type="number" name="extra_adults" min={0} max={30} defaultValue={guest.extra_adults} className={number} />
                </label>
                <label className="text-[14px] text-ink">
                  Children
                  <input type="number" name="extra_kids" min={0} max={30} defaultValue={guest.extra_kids} className={number} />
                </label>
              </div>
            </fieldset>
            <label className="text-[14px] text-muted">
              Anything you can&apos;t eat? One per line.
              <textarea
                name="needs"
                rows={3}
                defaultValue={guest.needs.join("\n")}
                className={field}
              />
              <span className="mt-1 block text-[13px] text-faint">
                Shared with this dinner, so whoever cooks can plan around it.
              </span>
            </label>
            <SubmitButton className="min-h-12 w-full rounded-full bg-pine px-6 text-[16px] font-semibold text-white transition-colors hover:bg-pine-deep sm:w-auto sm:self-start">
              Save my answer
            </SubmitButton>
          </form>
          <form action={remove} className="mt-4">
            <SubmitButton className="min-h-11 text-[14px] text-danger underline">
              Delete my answer
            </SubmitButton>
          </form>
        </>
      )}
    </main>
  );
}
