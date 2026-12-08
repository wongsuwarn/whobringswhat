import { Avatar } from "@/components/Avatar";
import { SubmitButton } from "@/components/SubmitButton";
import { TrashIcon } from "@/components/icons";
import {
  postMessageAction,
  deleteMessageAction,
} from "@/app/trips/[tripId]/actions";
import { messageTimeLabel } from "@/lib/dates";
import type { Thread } from "@/lib/messages";

/**
 * The conversation about one thing — an item, an ask, a meal, or the trip.
 *
 * There is deliberately no free-standing version of this: a message always
 * hangs off the object it's about, which is the whole reason it's worth
 * having here rather than in the group chat everyone already has. The chat
 * can't put the answer next to the tent.
 *
 * A plain server-action form like everything else, so it works with no
 * JavaScript. Every anchor renders the same component; only the hidden input
 * that names the anchor changes.
 */
export function MessageThread({
  thread,
  tripId,
  currentMemberId,
  returnTo,
  anchor,
  householdName,
  heading = "Talk",
  placeholder,
  emptyLine,
}: {
  thread: Thread;
  tripId: string;
  currentMemberId: string | null;
  /** URL to land back on — keeps the sheet or panel open across a post. */
  returnTo: string;
  /** Exactly one, or none at all for the trip itself. */
  anchor: { itemId?: string; askId?: string; mealId?: string };
  /** Resolves a member's household for the byline, when there are any. */
  householdName?: (subgroupId: string | null) => string | null;
  heading?: string;
  placeholder: string;
  /** What this thread is for, shown when nobody has said anything yet. */
  emptyLine: string;
}) {
  const hidden = (
    <>
      <input type="hidden" name="trip_id" value={tripId} />
      <input type="hidden" name="return_to" value={returnTo} />
      {anchor.itemId && (
        <input type="hidden" name="item_id" value={anchor.itemId} />
      )}
      {anchor.askId && (
        <input type="hidden" name="ask_id" value={anchor.askId} />
      )}
      {anchor.mealId && (
        <input type="hidden" name="meal_id" value={anchor.mealId} />
      )}
    </>
  );

  return (
    <section className="flex flex-col gap-2.5">
      <p className="stencil text-faint">
        {heading}
        {thread.messages.length > 0 && ` · ${thread.messages.length}`}
      </p>

      {thread.messages.length === 0 ? (
        <p className="text-[13px] leading-relaxed text-muted">{emptyLine}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {thread.messages.map((message) => {
            const mine = message.author_member_id === currentMemberId;
            const house = householdName?.(message.author.subgroup_id) ?? null;
            return (
              <li key={message.id} className="flex items-start gap-2.5">
                <Avatar
                  memberId={message.author.id}
                  name={message.author.display_name}
                  color={message.author.avatar_color}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-faint">
                    <span className="font-medium text-muted">
                      {mine ? "You" : message.author.display_name}
                    </span>
                    {house && ` · ${house}`}
                    {" · "}
                    {messageTimeLabel(message.created_at)}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line text-[13.5px] leading-relaxed text-ink">
                    {message.body}
                  </p>
                </div>
                {/* Your own words are yours to take back. There's no edit:
                    a message someone has already answered shouldn't change
                    underneath the reply. */}
                {mine && (
                  <form action={deleteMessageAction} className="flex shrink-0">
                    <input type="hidden" name="trip_id" value={tripId} />
                    <input type="hidden" name="return_to" value={returnTo} />
                    <input type="hidden" name="message_id" value={message.id} />
                    <SubmitButton
                      aria-label="Delete your message"
                      title="Delete your message"
                      className="-ml-1 -mr-1 -mt-1 -mb-1 px-1 pb-1 pt-1.5 text-faint transition-colors hover:text-danger"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </SubmitButton>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Dashed border is this app's "something goes in here" idiom. */}
      <form
        action={postMessageAction}
        className="flex items-center gap-2 rounded-xl border border-dashed border-hairline-strong p-2"
      >
        {hidden}
        <input
          name="body"
          maxLength={2000}
          placeholder={placeholder}
          aria-label={placeholder}
          className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1.5 text-[14px] placeholder:text-faint focus:outline-none"
        />
        <SubmitButton className="shrink-0 rounded-lg bg-pine px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-pine-deep">
          Post
        </SubmitButton>
      </form>
    </section>
  );
}

/**
 * The count that appears on a row you could open — a list, an item, a meal.
 * Quiet when it's just history, amber when somebody said something you
 * haven't read, matching the amber-means-a-gap-needing-a-human rule.
 */
export function TalkIcon({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 14.5a2 2 0 0 1-2 2H8l-4 3.5v-14a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function TalkChip({ thread }: { thread: Thread }) {
  const total = thread.messages.length;
  if (total === 0) return null;
  const unread = thread.unread > 0;

  return (
    <span
      title={
        unread
          ? `${thread.unread} new of ${total}`
          : `${total} message${total === 1 ? "" : "s"}`
      }
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${
        unread ? "bg-amber-soft text-amber-deep" : "bg-canvas text-muted"
      }`}
    >
      <TalkIcon />
      {unread ? thread.unread : total}
      <span className="sr-only">
        {unread
          ? ` unread message${thread.unread === 1 ? "" : "s"}`
          : ` message${total === 1 ? "" : "s"}`}
      </span>
    </span>
  );
}
