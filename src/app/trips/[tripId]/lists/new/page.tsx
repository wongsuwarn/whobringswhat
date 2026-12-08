import Link from "next/link";
import { notFound } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import { getTemplates } from "@/lib/data/trips";
import { templateProvenanceLine } from "@/lib/templates";
import { ArrowLeftIcon, LockIcon } from "@/components/icons";
import { createListAction } from "../../actions";

/**
 * Scope is chosen here in plain words — the one place the permission model
 * needs explaining, so it's explained in a sentence, once. It's offered on
 * every *group* trip, households or not: this section used to be gated on
 * having a household, which meant the people most likely to want a list of
 * their own (a two-person trip with no households at all) were shown no
 * choice whatsoever. Solo trips still see nothing, because there every list
 * is already yours.
 */
export default async function NewListPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ error?: string; kind?: string; scope?: string }>;
}) {
  const { tripId } = await params;
  const { error, kind: kindParam, scope: scopeParam } = await searchParams;
  const { supabase, user, trip, members, subgroups, currentMember, isGroupTrip } =
    await getTripBundle(tripId);
  if (!trip) notFound();

  const { starter, mine, shared } = await getTemplates(
    supabase,
    trip?.kind ?? "trip",
    user.id,
  );
  const mySubgroup =
    subgroups.find((s) => s.id === currentMember?.subgroup_id) ?? null;
  const hasTemplates = starter.length > 0 || mine.length > 0 || shared.length > 0;

  const radioCard =
    "flex cursor-pointer items-start gap-3 border-b border-hairline px-4 py-3 transition-colors last:border-0 has-[:checked]:bg-pine-soft/60";
  const radioDot =
    "mt-0.5 h-[18px] w-[18px] shrink-0 appearance-none rounded-full border border-hairline-strong transition-colors checked:border-[5px] checked:border-pine";

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-2xl px-5 pb-24 pt-6 sm:px-6 sm:pt-10"
    >
      <Link
        href={`/trips/${tripId}`}
        className="stencil inline-flex items-center gap-1 text-faint transition-colors hover:text-ink"
      >
        <ArrowLeftIcon className="h-4 w-4" /> {trip.name}
      </Link>

      <h1 className="mt-2 text-[26px] font-bold leading-tight text-ink">
        New list
      </h1>

      {error && (
        <p className="mt-5 rounded-lg bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      <form action={createListAction} className="mt-6 flex flex-col gap-6">
        <input type="hidden" name="trip_id" value={tripId} />

        <section>
          <label htmlFor="list-name" className="stencil text-faint">
            Name
          </label>
          {/* Not `required`: a template brings its own name, and the server
              only insists on one for a blank list. HTML validation can't see
              which radio is picked, so the check lives where it can. */}
          <input
            id="list-name"
            name="name"
            placeholder="Sleeping kit"
            className="mt-2 w-full rounded-lg border border-hairline-strong bg-surface px-3.5 py-2.5 text-[15px] placeholder:text-faint focus:border-pine focus:outline-none"
          />
          {hasTemplates && (
            <p className="mt-1.5 text-[12.5px] text-faint">
              Leave it blank to take the name of whatever you start from.
            </p>
          )}
        </section>

        <section>
          <p className="stencil text-faint">Kind</p>
          <div className="mt-2 flex overflow-hidden rounded-xl border border-hairline-strong">
            {[
              { value: "packing", label: "Packing", hint: "gear you own" },
              { value: "shopping", label: "Shopping", hint: "stuff to buy" },
            ].map((k, idx) => (
              <label
                key={k.value}
                className={`flex-1 cursor-pointer px-3 py-2.5 text-center transition-colors has-[:checked]:bg-pine has-[:checked]:text-white ${
                  idx > 0 ? "border-l border-hairline-strong" : ""
                }`}
              >
                <input
                  type="radio"
                  name="kind"
                  value={k.value}
                  defaultChecked={
                    kindParam ? kindParam === k.value : idx === 0
                  }
                  className="sr-only"
                />
                <span className="block text-[13.5px] font-semibold">
                  {k.label}
                </span>
                <span className="block text-[11.5px] opacity-70">{k.hint}</span>
              </label>
            ))}
          </div>
        </section>

        {isGroupTrip && (
          <section>
            <p className="stencil text-faint">Whose list is it?</p>
            <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
              <label className={radioCard}>
                <input
                  type="radio"
                  name="scope"
                  value="everyone"
                  defaultChecked={
                    scopeParam ? scopeParam === "everyone" : !mySubgroup
                  }
                  className={radioDot}
                />
                <span>
                  <span className="block text-[14.5px] font-semibold text-ink">
                    Everyone
                  </span>
                  <span className="block text-[12.5px] text-muted">
                    All {members.length} can add, claim and edit
                  </span>
                </span>
              </label>
              {mySubgroup && (
                <label className={radioCard}>
                  <input
                    type="radio"
                    name="scope"
                    value={mySubgroup.id}
                    defaultChecked={
                      scopeParam ? scopeParam === mySubgroup.id : true
                    }
                    className={radioDot}
                  />
                  <span>
                    <span className="block text-[14.5px] font-semibold text-ink">
                      {mySubgroup.name}
                    </span>
                    <span className="block text-[12.5px] text-muted">
                      Others can see it — only your household can touch it
                    </span>
                  </span>
                </label>
              )}
              <label className={radioCard}>
                <input
                  type="radio"
                  name="scope"
                  value="personal"
                  defaultChecked={scopeParam === "personal"}
                  className={radioDot}
                />
                <span>
                  <span className="flex items-center gap-1.5 text-[14.5px] font-semibold text-ink">
                    <LockIcon className="h-[15px] w-[15px] text-faint" />
                    Just me
                  </span>
                  <span className="block text-[12.5px] text-muted">
                    Nobody else on the trip can see it
                  </span>
                </span>
              </label>
            </div>
          </section>
        )}

        {hasTemplates && (
          <section>
            <p className="stencil text-faint">Start from</p>
            <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
              <label className={radioCard}>
                <input
                  type="radio"
                  name="template_id"
                  value=""
                  defaultChecked
                  className={radioDot}
                />
                <span className="text-[14.5px] font-medium text-muted">
                  Blank list
                </span>
              </label>
            </div>

            {/* Two groups, not one mixed pile: a list the platform wrote and
                a list you saved off your own trip answer different questions,
                and only the second one's fork count means anything to you. */}
            {starter.length > 0 && (
              <>
                <p className="stencil mt-4 text-faint">Starter lists</p>
                <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
                  {starter.map((t) => (
                    <label key={t.id} className={radioCard}>
                      <input
                        type="radio"
                        name="template_id"
                        value={t.id}
                        className={radioDot}
                      />
                      <span>
                        <span className="block text-[14.5px] font-semibold text-ink">
                          {t.name}
                        </span>
                        {t.description && (
                          <span className="block text-[12.5px] leading-snug text-muted">
                            {t.description}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              </>
            )}

            {mine.length > 0 && (
              <>
                <p className="stencil mt-4 text-faint">Your templates</p>
                <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
                  {mine.map((t) => (
                    <label key={t.id} className={radioCard}>
                      <input
                        type="radio"
                        name="template_id"
                        value={t.id}
                        className={radioDot}
                      />
                      <span>
                        <span className="block text-[14.5px] font-semibold text-ink">
                          {t.name}
                        </span>
                        <span className="block font-mono text-[11px] text-faint">
                          {t.fork_count > 0
                            ? `used ${t.fork_count}×`
                            : "not used yet"}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </>
            )}

            {shared.length > 0 && (
              <>
                <p className="stencil mt-4 text-faint">Shared by others</p>
                <div className="mt-2 overflow-hidden rounded-xl border border-hairline bg-surface">
                  {shared.map((t) => (
                    <label key={t.id} className={radioCard}>
                      <input
                        type="radio"
                        name="template_id"
                        value={t.id}
                        className={radioDot}
                      />
                      <span>
                        <span className="block text-[14.5px] font-semibold text-ink">
                          {t.name}
                        </span>
                        {templateProvenanceLine(t) && (
                          <span className="block text-[12.5px] leading-snug text-muted">
                            {templateProvenanceLine(t)}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              </>
            )}

            <p className="mt-3 text-[12.5px] text-faint">
              Save any list as a template from its own page.
            </p>
          </section>
        )}

        <button
          type="submit"
          className="rounded-full bg-pine px-5 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep"
        >
          Create list
        </button>
      </form>
    </main>
  );
}
