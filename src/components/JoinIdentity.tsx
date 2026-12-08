import type { TripPreview } from "@/lib/data/trips";
import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * "Which one are you?" — the last step of joining, and the one that makes a
 * member a name before it's an account: tap the name someone already wrote
 * down for you and everything assigned to it is yours. "Someone else?" is
 * always available underneath, because the person sharing doesn't always
 * remember to add everybody first.
 *
 * Shared by both entry points (a share link, a short code) so the rule that
 * matters can't drift between them: dependents are filtered out here, once.
 * A small child doesn't hold an account, let alone answer "which one are
 * you?" — the same reasoning as assignableMembersForList().
 *
 * A dinner guest reply is not a claimable name either. Both preview RPCs
 * omit any member that has a guest_device_secrets row, so this list never
 * receives one. Linking that reply stays on adopt_guest_rsvp.
 */
export function JoinIdentity({
  members,
  preferredName,
  action,
  hidden,
  preselectMemberId,
}: {
  members: TripPreview["members"];
  /** From the account page's "what should we call you?" — a returning user shouldn't retype their own name on every invite. */
  preferredName: string | null;
  action: (formData: FormData) => Promise<void>;
  /** What identifies the trip to the action (`token` or `code`), plus any deep-link target. */
  hidden: Record<string, string>;
  /**
   * A per-member invite link (0097/0099) already knows which unlinked
   * member it's for — render just that one highlighted button instead of
   * the full "which one are you?" list. Falls back to the full list if the
   * id doesn't match anything still unlinked (already claimed, a stale
   * link, or no preselect at all).
   */
  preselectMemberId?: string | null;
}) {
  const unlinked = members.filter((m) => !m.linked && !m.is_dependent);
  const preselected = preselectMemberId
    ? (unlinked.find((m) => m.id === preselectMemberId) ?? null)
    : null;
  const pickList = preselected ? [preselected] : unlinked;
  const hiddenFields = Object.entries(hidden).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));

  return (
    <div className="mt-7 flex flex-col gap-5">
      {pickList.length > 0 && (
        <section>
          {preselected ? (
            <form action={action}>
              {hiddenFields}
              <input type="hidden" name="member_id" value={preselected.id} />
              <SubmitButton className="flex w-full items-center justify-center gap-2.5 rounded-full bg-pine px-5 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-pine-deep">
                <Avatar
                  memberId={preselected.id}
                  name={preselected.display_name}
                  size="sm"
                  color={preselected.avatar_color}
                />
                Join as {preselected.display_name}
              </SubmitButton>
            </form>
          ) : (
            <>
              <p className="stencil text-faint">Which one are you?</p>
              <div className="mt-2 overflow-hidden border border-hairline-strong bg-surface">
                {pickList.map((m) => (
                  <form key={m.id} action={action}>
                    {hiddenFields}
                    <input type="hidden" name="member_id" value={m.id} />
                    <SubmitButton className="flex w-full items-center gap-3 border-b border-hairline px-4 py-3 text-left transition-colors last:border-0 hover:bg-pine-soft/40">
                      <Avatar
                        memberId={m.id}
                        name={m.display_name}
                        size="md"
                        color={m.avatar_color}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14.5px] font-semibold text-ink">
                          I&apos;m {m.display_name}
                        </span>
                        {m.subgroup_name && (
                          <span className="block text-[12.5px] text-faint">
                            {m.subgroup_name}
                          </span>
                        )}
                      </span>
                      <span aria-hidden="true" className="text-faint">
                        &rsaquo;
                      </span>
                    </SubmitButton>
                  </form>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      <section>
        {pickList.length > 0 && (
          <p className="stencil text-faint">
            {preselected ? "Not them?" : "Someone else?"}
          </p>
        )}
        <form
          action={action}
          className={`flex gap-2 ${pickList.length > 0 ? "mt-2" : ""}`}
        >
          {hiddenFields}
          <input
            name="display_name"
            required
            defaultValue={preferredName ?? ""}
            placeholder="Your first name or nickname"
            autoComplete="off"
            className="min-w-0 flex-1 border border-rule-strong bg-surface px-3.5 py-2.5 text-[15px] placeholder:text-faint focus:border-pine focus:outline-none"
          />
          <SubmitButton className="shrink-0 rounded-full bg-pine px-5 py-2.5 text-[14.5px] font-semibold text-white transition-colors hover:bg-pine-deep">
            Join
          </SubmitButton>
        </form>
      </section>
    </div>
  );
}
