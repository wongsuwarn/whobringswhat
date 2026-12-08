import Link from "next/link";
import { notFound } from "next/navigation";
import { getTripBundle } from "@/lib/data/bundle";
import {
  ensureInviteCode,
  getAccountDietaryNeeds,
  getMemberRemovalPreview,
  getTripDietaryTags,
  getTripMeals,
} from "@/lib/data/trips";
import { joinCodeAddress } from "@/lib/site";
import { tripPhase } from "@/lib/dates";
import { Avatar } from "@/components/Avatar";
import { InviteBoxDetails, inviteBoxStage } from "@/components/InviteBox";
import {
  PERSON_COLORS,
  PERSON_COLOR_NAMES,
  personColor,
} from "@/lib/avatar";
import { AutoSubmitSelect } from "@/components/AutoSubmitSelect";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { LeaveIcon, PencilIcon, TrashIcon, XIcon } from "@/components/icons";
import { SectionHeader } from "@/components/SectionHeader";
import { SubmitButton } from "@/components/SubmitButton";
import type { TripMember } from "@/types/models";
import {
  addDietaryTagAction,
  addMemberAction,
  assignMemberSubgroupAction,
  createSubgroupAction,
  deleteDietaryTagAction,
  deleteSubgroupAction,
  removeMemberAction,
  rotateInviteCodeAction,
  rotateShareTokenAction,
  setMemberColorAction,
  setMemberDependentAction,
  setMemberAnonymizeNameAction,
  setMemberDisplayNameAction,
} from "../../actions";
import {
  copySavedDietaryNeedsAction,
  setKeepDietaryNeedsAction,
} from "../../dinner-actions";

/**
 * Section air (Kit List composition, same tiers as `(tabs)/page.tsx`'s own
 * `AIR`): peer household sections stay even (`section`), the add-person
 * panel below them is its own movement.
 */
const AIR = {
  section: "mt-8",
  movement: "mt-10",
} as const;

/**
 * Mirrors remove_trip_member's own permission check (migration 0117) exactly,
 * so the UI never offers a control the RPC would refuse: self-removal for
 * anyone (except an owner leaving a trip others have already joined — there's
 * no ownership transfer), or the trip owner removing any other non-owner
 * member.
 */
function canRemoveMember(
  target: TripMember,
  viewer: TripMember | null,
  memberCount: number,
): boolean {
  if (!viewer) return false;
  if (target.id === viewer.id) {
    return target.role !== "owner" || memberCount === 1;
  }
  return viewer.role === "owner" && target.role !== "owner";
}

/**
 * The roster and the household map. Each row answers the group's real
 * question about a person — what are they covering? — and "hasn't joined
 * yet" is a normal state, not an error: members are names first, accounts
 * second.
 */
export default async function PeoplePage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{
    error?: string;
    confirm?: string;
    cloned?: string;
    invite_status?: string;
    rename?: string;
    rename_name?: string;
  }>;
}) {
  const { tripId } = await params;
  const { error, confirm, cloned, invite_status, rename, rename_name } =
    await searchParams;
  const {
    supabase,
    trip,
    lists,
    members,
    subgroups,
    threads,
    currentMember,
    isGroupTrip,
    vocab: v,
  } = await getTripBundle(tripId);
  if (!trip) notFound();

  const dietaryTags = await getTripDietaryTags(supabase, tripId);
  const isDinner = trip.is_dinner === true;
  const savedNeeds =
    isDinner && currentMember ? await getAccountDietaryNeeds(supabase) : [];
  const returnTo = `/trips/${tripId}/people`;

  // Packers only (a dependent never "joins") — whether everyone from last
  // time already joined, for the just-cloned banner below, and the input to
  // inviteBoxStage below.
  const packers = members.filter((m) => !m.is_dependent);
  const unjoinedPackers = packers.filter((m) => !m.user_id);

  // The invite widget (link, sayable code, Reset links) lives once in the
  // shared (tabs)/layout.tsx header, rendered above the tab bar on every
  // tab — except once `inviteBoxStage` says "folded" (most of the group has
  // already joined), at which point the header stops rendering it at all
  // and this is the one place it still lives, same as it did before that
  // header consolidation. Also fetched for the two reset confirm dialogs'
  // own copy below either way — the reset-link one notes the code is
  // untouched, the reset-code one names it ("Anyone still holding AB321…").
  const foldedIntoPeople = inviteBoxStage(
    unjoinedPackers.length,
    packers.length,
    isGroupTrip,
    tripPhase(trip.start_date, trip.end_date, trip.date_precision) === "past",
  ) === "folded";
  const inviteCode =
    foldedIntoPeople ||
    ((confirm === "reset-link" || confirm === "reset-code") &&
      currentMember?.role === "owner")
      ? await ensureInviteCode(supabase, trip)
      : null;
  const codeAddress = foldedIntoPeople ? await joinCodeAddress() : "";

  // What is each person on the hook for, across every list?
  const covering = new Map<string, { committed: number; offered: number }>();
  for (const item of lists.flatMap((l) => l.items)) {
    if (item.status === "not_needed") continue;
    for (const c of item.claims) {
      const entry = covering.get(c.trip_member_id) ?? {
        committed: 0,
        offered: 0,
      };
      if (c.kind === "offer") entry.offered += 1;
      else entry.committed += 1;
      covering.set(c.trip_member_id, entry);
    }
  }

  // A household can be removed (only when empty) via the same confirm-dialog
  // pattern as reset-link and member removal.
  const confirmingHouseholdId = confirm?.startsWith("remove-household-")
    ? confirm.slice("remove-household-".length)
    : null;
  const confirmingHousehold = confirmingHouseholdId
    ? (subgroups.find((sg) => sg.id === confirmingHouseholdId) ?? null)
    : null;

  // Only offer removal where remove_trip_member (0117) would actually allow
  // it — self, or the owner removing someone else — so a hand-crafted
  // ?confirm=<id> for an unauthorized target just shows nothing, same as
  // before this permission narrowing existed.
  const memberCount = members.length;
  const confirmingMember =
    members.find(
      (m) => m.id === confirm && canRemoveMember(m, currentMember, memberCount),
    ) ?? null;
  const confirmingIsSelf = confirmingMember?.id === currentMember?.id;
  // The only way this control reaches an owner at all is the solo-leave
  // case (canRemoveMember only admits an owner target when memberCount===1)
  // — leaving then deletes the whole trip rather than just this row, so its
  // consequences read completely differently from an ordinary removal.
  const confirmingIsSoloOwnerLeaving =
    confirmingIsSelf && confirmingMember?.role === "owner";
  const confirmingMeals = confirmingMember
    ? (await getTripMeals(supabase, tripId)).filter(
        (m) => m.assigned_to === confirmingMember.id,
      )
    : [];
  const confirmingCover = confirmingMember
    ? covering.get(confirmingMember.id)
    : undefined;
  const confirmingMessageCount = confirmingMember
    ? [...threads.values()].reduce(
        (n, t) =>
          n +
          t.messages.filter(
            (m) => m.author_member_id === confirmingMember.id,
          ).length,
        0,
      )
    : 0;
  // Reveals whether the target owns a personal list and how many items are
  // on it — the one significant side effect of removal (lists.owner_member_id
  // cascades) that RLS otherwise hides from anyone but the list's own owner.
  // Fetched via the same permission gate as removal itself (0117), so it
  // never discloses more than the removal is about to destroy.
  const confirmingRemovalPreview = confirmingMember
    ? await getMemberRemovalPreview(supabase, confirmingMember.id)
    : null;
  const totalListCount = lists.length;
  const totalItemCount = lists.reduce((n, l) => n + l.items.length, 0);

  // One string rather than interleaved JSX — see the same note on the list
  // page; JSX quietly swallows the spaces around punctuation like this.
  const removeConsequences = confirmingIsSoloOwnerLeaving
    ? `This ${v.noun} will be deleted, since you're the only one on it — its ${totalListCount} list${totalListCount === 1 ? "" : "s"} and ${totalItemCount} item${totalItemCount === 1 ? "" : "s"} go with it.`
    : confirmingMember
      ? [
          confirmingCover?.committed
            ? `The ${confirmingCover.committed} item${confirmingCover.committed === 1 ? "" : "s"} ${confirmingIsSelf ? "you're" : "they're"} bringing will reopen as ${confirmingCover.committed === 1 ? "a gap" : "gaps"} for someone else to pick up.`
            : `${confirmingIsSelf ? "You're" : "They're"} not covering anything, so no items are affected.`,
          confirmingCover?.offered
            ? ` ${confirmingCover.offered} spare offer${confirmingCover.offered === 1 ? "" : "s"} disappear${confirmingCover.offered === 1 ? "s" : ""} too.`
            : "",
          confirmingMeals.length > 0
            ? ` ${confirmingMeals.length} meal${confirmingMeals.length === 1 ? "" : "s"} (${confirmingMeals.map((m) => m.name).join(", ")}) will need a new cook.`
            : "",
          // Their messages go with them (author_member_id cascades), which
          // silently rewrites half a conversation — worth saying out loud
          // before it happens, not discovering afterwards.
          confirmingMessageCount > 0
            ? ` ${confirmingMessageCount} message${confirmingMessageCount === 1 ? "" : "s"} ${confirmingIsSelf ? "you've" : "they've"} posted ${confirmingMessageCount === 1 ? "goes" : "go"} too, including replies others were answering.`
            : "",
          // Personal lists are the one thing not readable trip-wide (0070) —
          // worth naming specifically, since losing a whole list silently
          // would be a real surprise, not just a reopened gap.
          confirmingRemovalPreview?.personalListName
            ? ` ${confirmingIsSelf ? "Your" : "Their"} personal list “${confirmingRemovalPreview.personalListName}” (${confirmingRemovalPreview.personalListItemCount} item${confirmingRemovalPreview.personalListItemCount === 1 ? "" : "s"}) will be deleted too.`
            : "",
          !confirmingIsSelf && !confirmingMember.user_id
            ? " They haven't joined yet, so nobody gets signed out."
            : "",
          confirmingIsSelf
            ? " You'll need the invite link again to come back."
            : "",
        ].join("")
      : "";

  // Real households always render — even empty ones — so an empty household
  // is visible and removable (the header counts every subgroup, so hiding an
  // empty one made the count read wrong and left it undeletable). The
  // "No household yet" catch-all only appears when someone's actually in it.
  const unhoused = members.filter((m) => !m.subgroup_id);
  const grouped: {
    id: string | null;
    title: string | null;
    members: TripMember[];
    you: boolean;
  }[] =
    subgroups.length > 0
      ? [
          ...subgroups.map((sg) => ({
            id: sg.id,
            title: sg.name,
            you: sg.id === currentMember?.subgroup_id,
            members: members.filter((m) => m.subgroup_id === sg.id),
          })),
          ...(unhoused.length > 0
            ? [{ id: null, title: "No household yet", you: false, members: unhoused }]
            : []),
        ]
      : [{ id: null, title: null, members, you: false }];

  return (
    <div className="[&>*:first-child]:mt-0">
      {error && (
        <p className="bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          {error}
        </p>
      )}

      {/* addMemberAction (0097/0099) appends this instead of a hard error —
          the member is always added either way, so this is a soft note, not
          a failure banner. */}
      {invite_status === "throttled" && (
        <p className="mt-3 bg-amber-soft px-3 py-2 text-[13px] text-amber-deep">
          They&apos;re added, but we couldn&apos;t send the invite email
          right now — you&apos;ve sent a lot of invites recently. Try again
          in a bit, or share the trip&apos;s invite link with them directly.
        </p>
      )}

      {/* Once most of the group has joined, `inviteBoxStage` stops rendering
          the widget in the shared trip header on every tab — this is the one
          place it still lives, same shape (link, sayable code, Reset) it had
          before that header consolidation. */}
      {foldedIntoPeople && (
        <InviteBoxDetails
          tripId={tripId}
          tripName={trip.name}
          noun={v.noun}
          shareToken={trip.share_token}
          shareText={`Join ${trip.name} — see who's coming and what to ${v.packVerb}.`}
          inviteCode={inviteCode}
          codeAddress={codeAddress}
          unlinkedCount={unjoinedPackers.length}
          isOwner={currentMember?.role === "owner"}
        />
      )}

      {/* Landing here straight off a clone (see cloneTripAction) rather than
          the usual Lists tab — only worth saying when everyone from last
          time already joined, so the quiet invite row above (either the
          shared trip header, or — once most people have joined — this page
          itself) would otherwise look like it's here for no reason. When
          someone still needs to join, the loud "Invite the others" card
          already explains itself. */}
      {cloned && unjoinedPackers.length === 0 && (
        <p className="mt-3 bg-pine-soft/50 px-3 py-2 text-[13px] text-pine-deep">
          New {v.noun} started — everyone from last time is already in.
          Anyone new coming this time? Send them the link above.
        </p>
      )}

      {grouped.map((group) => (
        <section key={group.id ?? group.title ?? "everyone"} className={AIR.section}>
          {group.title && (
            <SectionHeader
              title={group.title}
              tone={group.you ? "pine" : "quiet"}
              trailing={
                group.id && group.members.length === 0 ? (
                  <Link
                    href={`${returnTo}?confirm=remove-household-${group.id}`}
                    aria-label={`Remove ${group.title}`}
                    title={`Remove ${group.title}`}
                    className="-m-1 shrink-0 p-1 text-faint transition-colors hover:text-danger"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </Link>
                ) : undefined
              }
            />
          )}
          <div className={`-mx-3 border-b border-hairline ${group.title ? "mt-2" : ""}`}>
            {group.members.length === 0 ? (
              <p className="px-3 py-3 text-[13px] text-faint">Nobody here yet</p>
            ) : (
              group.members.map((member) => {
              const isYou = member.id === currentMember?.id;
              const cover = covering.get(member.id);
              const tags = dietaryTags.filter(
                (t) => t.trip_member_id === member.id,
              );
              // Null (not "Not covering anything yet") when there's nothing to
              // report — an absent line is quieter than a per-person "yet".
              const coverLine =
                [
                  cover?.committed
                    ? isDinner
                      ? `Bringing ${cover.committed} dish${cover.committed === 1 ? "" : "es"}`
                      : `Covering ${cover.committed} item${cover.committed === 1 ? "" : "s"}`
                    : null,
                  cover?.offered
                    ? `${cover.offered} spare${cover.offered === 1 ? "" : "s"} offered`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || null;

              // Deliberately narrower than can_see_real_name (0090)'s
              // household match: that carve-out ("both subgroup_id null
              // counts as one shared household") was reasoned for a read,
              // where failing open on a no-households trip is harmless. A
              // write can't reuse it as-is — every member shares
              // subgroup_id === null on that same trip, so it would let any
              // joined adult rename any other joined adult. Rename yourself,
              // always; or rename a same-household member who has no
              // account of their own (a dependent, since
              // join_trip_member_internal refuses to link a user_id to an
              // is_dependent row) — mirrored exactly by
              // set_member_display_name's own check.
              const canRenameMember =
                currentMember?.id === member.id ||
                (!member.user_id &&
                  (currentMember?.subgroup_id ?? null) ===
                    (member.subgroup_id ?? null));
              const isRenaming = rename === member.id;

              return (
                <details
                  key={member.id}
                  className="group border-b border-hairline last:border-0"
                  open={(isYou && tags.length === 0) || isRenaming}
                >
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 transition-colors hover:bg-pine-soft/30 [&::-webkit-details-marker]:hidden">
                    <Avatar
                      memberId={member.id}
                      name={member.display_name}
                      size="md"
                      color={member.avatar_color}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[14.5px] font-semibold text-ink">
                        {member.display_name}
                        {isYou && (
                          <span className="stencil rounded-full border border-pine/40 px-2 py-px text-pine">
                            you
                          </span>
                        )}
                        {member.role === "owner" && (
                          <span className="stencil text-faint">owner</span>
                        )}
                        {tags.map((t) => (
                          <span
                            key={t.id}
                            className="rounded-full border border-hairline-strong px-2 py-px text-[10.5px] font-semibold text-muted"
                          >
                            {t.tag}
                          </span>
                        ))}
                      </p>
                      {(() => {
                        const joinPrefix =
                          !member.user_id && !member.is_dependent;
                        // invited_email is already masked server-side
                        // (trip_members_visible/0097) to null for anyone but
                        // the account that entered it; invite_pending is the
                        // unmasked "some invite exists" fact everyone else
                        // gets instead — same captain decision as packed
                        // status and dependent-name masking elsewhere.
                        const inviteNote = member.invited_email
                          ? `Invite sent to ${member.invited_email}`
                          : member.invite_pending
                            ? "Invite sent"
                            : null;
                        const extras =
                          (member.extra_adults ?? 0) + (member.extra_kids ?? 0);
                        const rsvp = !isDinner
                          ? null
                          : member.attendance === "in"
                            ? `Coming${extras > 0 ? ` +${extras}` : ""}`
                            : member.attendance === "probably"
                              ? `Probably${extras > 0 ? ` +${extras}` : ""}`
                              : member.is_dependent
                                ? null
                                : "Hasn't said yet";
                        const rest = member.is_dependent
                          ? isDinner
                            ? "Comes with their family"
                            : "Doesn't pack their own bag"
                          : [rsvp, inviteNote, coverLine].filter(Boolean).join(" · ") ||
                            null;
                        if (!joinPrefix && !rest) return null;
                        return (
                          <p className="text-[12.5px] text-muted">
                            {joinPrefix && (
                              <span className="text-faint">
                                Hasn&apos;t joined yet{rest ? " · " : ""}
                              </span>
                            )}
                            {rest}
                          </p>
                        );
                      })()}
                    </div>
                    <span
                      aria-hidden="true"
                      className="text-faint transition-transform group-open:rotate-90"
                    >
                      &rsaquo;
                    </span>
                  </summary>

                  <div className="flex flex-wrap items-center gap-3 border-t border-hairline bg-canvas/50 px-3 py-3">
                    {/* Rename lives here rather than as a pencil beside the
                        name in the summary above — a link or form nested
                        inside <summary> risks double-firing the disclosure
                        toggle along with its own click, so the affordance
                        sits in this always-editable panel instead, same
                        location as every other per-member control below
                        (household, dependent flag, colour). Gated the same
                        way as anonymize_name: yourself, or your own
                        household — mirrors can_see_real_name (0090), which
                        the RPC itself enforces. */}
                    {canRenameMember &&
                      (isRenaming ? (
                        <form
                          action={setMemberDisplayNameAction}
                          className="flex w-full items-center gap-2"
                        >
                          <input type="hidden" name="trip_id" value={tripId} />
                          <input
                            type="hidden"
                            name="return_to"
                            value={returnTo}
                          />
                          <input
                            type="hidden"
                            name="member_id"
                            value={member.id}
                          />
                          <input
                            name="name"
                            autoFocus
                            defaultValue={
                              isRenaming && rename_name
                                ? rename_name
                                : member.display_name
                            }
                            aria-label={`Rename ${member.display_name}`}
                            className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-2.5 py-1.5 text-[12.5px] text-ink focus:border-pine focus:outline-none"
                          />
                          <SubmitButton className="text-[12.5px] font-medium text-pine">
                            Save
                          </SubmitButton>
                          <Link
                            href={returnTo}
                            aria-label="Cancel"
                            title="Cancel"
                            className="-m-1 shrink-0 p-1 text-faint transition-colors hover:text-ink"
                          >
                            <XIcon className="h-4 w-4" />
                          </Link>
                        </form>
                      ) : (
                        <Link
                          href={`${returnTo}?rename=${member.id}`}
                          aria-label={`Rename ${member.display_name}`}
                          title="Rename"
                          className="-m-1 inline-flex items-center gap-1 p-1 text-[12.5px] font-medium text-muted transition-colors hover:text-pine"
                        >
                          <PencilIcon className="h-3.5 w-3.5" />
                          Rename
                        </Link>
                      ))}

                    {(!isDinner || isYou) && (
                    <form
                      action={addDietaryTagAction}
                      className="flex items-center gap-1.5"
                    >
                      <input type="hidden" name="trip_id" value={tripId} />
                      <input type="hidden" name="return_to" value={returnTo} />
                      <input
                        type="hidden"
                        name="trip_member_id"
                        value={member.id}
                      />
                      <input
                        name="tag"
                        placeholder="Dietary note (optional)"
                        className="min-w-40 rounded-lg border border-hairline-strong bg-surface px-2.5 py-1.5 text-[12.5px] placeholder:text-faint focus:border-pine focus:outline-none"
                      />
                      <SubmitButton
                        className="text-[12.5px] font-medium text-muted transition-colors hover:text-pine"
                      >
                        Add
                      </SubmitButton>
                    </form>
                    )}
                    {isDinner && isYou && (
                      <p className="text-[12.5px] text-faint">
                        Shared with this dinner and used for suggestions.
                      </p>
                    )}

                    {tags.map((t) =>
                      !isDinner || isYou || currentMember?.role === "owner" ? (
                        <form key={t.id} action={deleteDietaryTagAction} className="flex">
                          <input type="hidden" name="trip_id" value={tripId} />
                          <input type="hidden" name="return_to" value={returnTo} />
                          <input type="hidden" name="tag_id" value={t.id} />
                          <SubmitButton
                            title={`Remove ${t.tag}`}
                            className="min-h-11 rounded-full bg-hairline/60 px-2.5 py-1 text-[11.5px] text-muted transition-colors hover:bg-amber-soft hover:text-amber-deep"
                          >
                            {t.tag} ×
                          </SubmitButton>
                        </form>
                      ) : (
                        <span
                          key={t.id}
                          className="rounded-full bg-hairline/60 px-2.5 py-1 text-[11.5px] text-muted"
                        >
                          {t.tag}
                        </span>
                      ),
                    )}
                    {isDinner && isYou && tags.length > 0 && (
                      <form action={setKeepDietaryNeedsAction}>
                        <input type="hidden" name="trip_id" value={tripId} />
                        <input type="hidden" name="return_to" value={returnTo} />
                        <input type="hidden" name="member_id" value={member.id} />
                        <input type="hidden" name="keep" value={member.keep_dietary_needs ? "0" : "1"} />
                        <SubmitButton className="min-h-11 text-[12.5px] text-pine underline">
                          {member.keep_dietary_needs ? "Don't keep these" : "Keep for next time"}
                        </SubmitButton>
                      </form>
                    )}
                    {isDinner && isYou && tags.length === 0 && savedNeeds.length > 0 && (
                      <form action={copySavedDietaryNeedsAction} className="flex flex-col gap-1">
                        <input type="hidden" name="trip_id" value={tripId} />
                        <input type="hidden" name="return_to" value={returnTo} />
                        <input type="hidden" name="member_id" value={member.id} />
                        <p className="text-[12.5px] text-muted">{savedNeeds.join(", ")}</p>
                        <SubmitButton className="min-h-11 self-start text-[12.5px] text-pine underline">
                          Add your saved needs
                        </SubmitButton>
                      </form>
                    )}

                    {subgroups.length > 0 && (
                      <form
                        action={assignMemberSubgroupAction}
                        className="flex items-center gap-1.5"
                      >
                        <input type="hidden" name="trip_id" value={tripId} />
                        <input type="hidden" name="return_to" value={returnTo} />
                        <input type="hidden" name="member_id" value={member.id} />
                        <AutoSubmitSelect
                          name="subgroup_id"
                          defaultValue={member.subgroup_id ?? ""}
                          aria-label="Household"
                          className="rounded-lg border border-hairline-strong bg-surface px-2.5 py-1.5 text-[12.5px] text-muted focus:border-pine focus:outline-none"
                        >
                          <option value="">No household</option>
                          {subgroups.map((sg) => (
                            <option key={sg.id} value={sg.id}>
                              {sg.name}
                            </option>
                          ))}
                        </AutoSubmitSelect>
                        <SubmitButton
                          className="text-[12.5px] font-medium text-muted transition-colors hover:text-pine"
                        >
                          Move
                        </SubmitButton>
                      </form>
                    )}

                    {/* A small child is on the trip but doesn't pack — saying
                        so keeps claim/coverage vocabulary off a solo trip. */}
                    {!member.user_id && (
                      <form action={setMemberDependentAction} className="flex">
                        <input type="hidden" name="trip_id" value={tripId} />
                        <input type="hidden" name="return_to" value={returnTo} />
                        <input type="hidden" name="member_id" value={member.id} />
                        <input
                          type="hidden"
                          name="is_dependent"
                          value={member.is_dependent ? "false" : "true"}
                        />
                        <SubmitButton
                          className="text-[12.5px] font-medium text-muted transition-colors hover:text-pine"
                        >
                          {member.is_dependent
                            ? "They pack their own bag"
                            : "They don't pack their own bag"}
                        </SubmitButton>
                      </form>
                    )}

                    {/* Only ever offered for a dependent — a child has no
                        account to set this themselves, and anonymizing an
                        adult's own name isn't this control's job. Also only
                        offered to the dependent's own household: unlike
                        is_dependent (a roster fact anyone can set), this is
                        a privacy choice — another household toggling it off
                        would defeat the point. Mirrors the RPC's own
                        can_see_real_name check (0090) so the control never
                        renders somewhere it would just fail. A visible "·"
                        keeps this from reading as one run-on sentence with
                        the is_dependent toggle right before it — same
                        separator idiom as the header's own date/count line. */}
                    {member.is_dependent &&
                      (currentMember?.id === member.id ||
                        (currentMember?.subgroup_id ?? null) ===
                          (member.subgroup_id ?? null)) && (
                      <form
                        action={setMemberAnonymizeNameAction}
                        className="flex items-center gap-1.5"
                      >
                        <span className="text-faint" aria-hidden="true">
                          ·
                        </span>
                        <input type="hidden" name="trip_id" value={tripId} />
                        <input
                          type="hidden"
                          name="return_to"
                          value={returnTo}
                        />
                        <input
                          type="hidden"
                          name="member_id"
                          value={member.id}
                        />
                        <input
                          type="hidden"
                          name="anonymize_name"
                          value={member.anonymize_name ? "false" : "true"}
                        />
                        <SubmitButton
                          className="text-[12.5px] font-medium text-muted transition-colors hover:text-pine"
                        >
                          {member.anonymize_name
                            ? "Show their name to others"
                            : "Hide their name from other households"}
                        </SubmitButton>
                      </form>
                    )}

                    {/* Your circle's colour — yours to pick, always; the
                        owner's to pick only for someone who hasn't joined
                        yet (the RPC enforces the same rule). A full-width
                        line break plus its own label ("Your colour", same
                        wording as the account page's own colour row) keeps
                        this from reading as a continuation of the dietary
                        note field when the row wraps — same adjacent-
                        controls problem the anonymize-name "·" separator
                        above solves a different way. */}
                    {(isYou ||
                      (currentMember?.role === "owner" && !member.user_id)) && (
                      <form
                        action={setMemberColorAction}
                        className="flex w-full flex-wrap items-center gap-1.5 border-t border-hairline pt-3"
                      >
                        <input type="hidden" name="trip_id" value={tripId} />
                        <input type="hidden" name="return_to" value={returnTo} />
                        <input type="hidden" name="member_id" value={member.id} />
                        <span className="mr-1 text-[12.5px] font-medium text-muted">
                          {isYou ? "Your colour" : `${member.display_name}'s colour`}
                        </span>
                        {PERSON_COLORS.map((hex) => {
                          const current =
                            (member.avatar_color ?? personColor(member.id)) ===
                            hex;
                          return (
                            <SubmitButton
                              key={hex}
                              name="color"
                              value={hex}
                              aria-label={`${isYou ? "Your colour" : `${member.display_name}'s colour`}: ${PERSON_COLOR_NAMES[hex]}${current ? " (current)" : ""}`}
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
                        {member.avatar_color && (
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

                    {canRemoveMember(member, currentMember, memberCount) && (
                      <Link
                        href={`${returnTo}?confirm=${member.id}`}
                        aria-label={isYou ? `Leave ${v.noun}` : `Remove ${member.display_name}`}
                        title={isYou ? `Leave ${v.noun}` : `Remove ${member.display_name}`}
                        className="-mr-1 -mb-1 -mt-1 ml-auto p-1 text-faint transition-colors hover:text-danger"
                      >
                        {isYou ? (
                          <LeaveIcon className="h-4 w-4" />
                        ) : (
                          <TrashIcon className="h-4 w-4" />
                        )}
                      </Link>
                    )}
                  </div>
                </details>
              );
              })
            )}
          </div>
        </section>
      ))}

      <section className={AIR.movement}>
        <SectionHeader title={isDinner ? "Add a guest" : "Add someone"} />
        <form action={addMemberAction} className="mt-3 flex flex-col gap-2">
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <div className="flex flex-wrap gap-2">
            <input
              name="display_name"
              required
              placeholder="Add someone by name"
              className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
            />
            {subgroups.length > 0 && (
              <select
                name="subgroup_id"
                defaultValue={currentMember?.subgroup_id ?? ""}
                aria-label="Household for the new person"
                className="rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] text-muted focus:border-pine focus:outline-none"
              >
                <option value="">No household yet</option>
                {subgroups.map((sg) => (
                  <option key={sg.id} value={sg.id}>
                    {sg.name}
                  </option>
                ))}
              </select>
            )}
            <SubmitButton
              className="rounded-lg bg-pine px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-pine-deep"
            >
              Add person
            </SubmitButton>
          </div>
          <div className="group/dep flex flex-wrap items-center gap-2">
            {/* `order-*` puts the email field first and the checkbox + its
                label on their own line underneath, independent of DOM order.
                The email-hiding toggle below reads the checkbox via
                `group-has-[]`, scoped to this container, rather than the
                old peer-checked sibling selector — that let the checkbox's
                tap-target wrapper (next) nest it without breaking the
                toggle. A native checkbox's own box doesn't grow with
                padding (confirmed live — getBoundingClientRect stayed
                15x15), so the WCAG 24x24 minimum comes from a padded
                wrapping <label> instead: clicking anywhere in it toggles
                the checkbox exactly like clicking the checkbox itself,
                while the drawn box inside stays visually 15x15. */}
            <input
              type="email"
              name="email"
              placeholder="Email (optional) — sends an invite link"
              className="order-1 min-w-40 flex-1 basis-full rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none group-has-[#add-person-dependent:checked]/dep:hidden"
            />
            {/* invited_email is masked to invited_by = auth.uid() (0097) —
                everyone else only ever sees that an invite is pending, never
                the address itself. */}
            <p className="order-1 basis-full text-[12px] text-faint group-has-[#add-person-dependent:checked]/dep:hidden">
              Only you can see this address — everyone else just sees that an
              invite&apos;s pending.
            </p>
            <label className="order-2 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center">
              <input
                type="checkbox"
                id="add-person-dependent"
                name="is_dependent"
                value="true"
                className="h-[15px] w-[15px] accent-pine"
              />
            </label>
            <label
              htmlFor="add-person-dependent"
              className="order-3 cursor-pointer text-[12.5px] text-muted"
            >
              <span className="font-medium text-ink">
                Doesn&apos;t pack their own bag
              </span>{" "}
              — a small child. Their things can still be tagged as theirs.
            </label>
          </div>
        </form>
        {isGroupTrip && (
          <form
            action={createSubgroupAction}
            className="mt-3 flex flex-wrap gap-2 border-t border-hairline pt-3"
          >
            <input type="hidden" name="trip_id" value={tripId} />
            <input type="hidden" name="return_to" value={returnTo} />
            <input
              name="name"
              required
              placeholder="New household — who packs from the same home?"
              className="min-w-40 flex-1 rounded-lg border border-hairline-strong bg-surface px-3 py-2 text-[14px] placeholder:text-faint focus:border-pine focus:outline-none"
            />
            <SubmitButton
              className="rounded-lg border border-hairline-strong px-4 py-2 text-[13.5px] font-medium text-muted transition-colors hover:border-pine hover:text-pine"
            >
              Add household
            </SubmitButton>
          </form>
        )}
      </section>

      {confirm === "reset-link" && currentMember?.role === "owner" && (
        <ConfirmDialog
          title="Reset the invite link?"
          consequences={`The current link stops working the moment you reset it — anyone you've already sent it to will need the new one.${inviteCode ? " The invite code is untouched and keeps working." : ""} Everyone who's already joined stays exactly where they are.`}
          confirmLabel="Reset link"
          cancelHref={returnTo}
          action={rotateShareTokenAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="return_to" value={returnTo} />
        </ConfirmDialog>
      )}

      {confirm === "reset-code" && currentMember?.role === "owner" && (
        <ConfirmDialog
          title="Reset the invite code?"
          consequences={`Anyone still holding ${inviteCode ?? "the old code"} won't be able to use it — they'll need the new one read out to them. The invite link is untouched and keeps working, and everyone who's already joined stays exactly where they are.`}
          confirmLabel="Reset code"
          cancelHref={returnTo}
          action={rotateInviteCodeAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="return_to" value={returnTo} />
        </ConfirmDialog>
      )}

      {confirmingMember && (
        <ConfirmDialog
          title={
            confirmingIsSoloOwnerLeaving
              ? `Delete “${trip.name}”?`
              : confirmingIsSelf
                ? `Leave “${trip.name}”?`
                : `Remove ${confirmingMember.display_name}?`
          }
          consequences={removeConsequences}
          confirmLabel={
            confirmingIsSoloOwnerLeaving
              ? "Delete it"
              : confirmingIsSelf
                ? `Leave ${v.noun}`
                : "Remove"
          }
          cancelHref={returnTo}
          action={removeMemberAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input
            type="hidden"
            name="return_to"
            value={confirmingIsSelf ? "/" : returnTo}
          />
          <input type="hidden" name="member_id" value={confirmingMember.id} />
        </ConfirmDialog>
      )}

      {confirmingHousehold && (
        <ConfirmDialog
          title={`Remove the household “${confirmingHousehold.name}”?`}
          consequences="It's empty, so nobody is affected — the household just goes away. You can always add it again."
          confirmLabel="Remove household"
          cancelHref={returnTo}
          action={deleteSubgroupAction}
        >
          <input type="hidden" name="trip_id" value={tripId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <input
            type="hidden"
            name="subgroup_id"
            value={confirmingHousehold.id}
          />
        </ConfirmDialog>
      )}
    </div>
  );
}
