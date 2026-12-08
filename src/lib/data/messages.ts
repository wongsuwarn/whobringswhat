import type { SupabaseClient } from "@supabase/supabase-js";
import type { MessageWithAuthor, ThreadRead } from "@/types/models";

// Only one FK points at trip_members here, but naming the constraint keeps
// this readable next to asks.ts and survives a second one being added.
const MESSAGE_SELECT = `
  *,
  author:trip_members!trip_messages_author_member_id_fkey ( id, display_name, subgroup_id, avatar_color )
`;

/**
 * Every message on the trip, oldest first — a thread reads downward like a
 * conversation, unlike the asks board where the newest ask is the live one.
 *
 * Fetched wholesale, the same way items and their claims already are: a trip
 * holds tens of these, not thousands, and one query the whole bundle shares
 * beats a query per open thread.
 */
export async function getTripMessages(
  supabase: SupabaseClient,
  tripId: string,
): Promise<MessageWithAuthor[]> {
  const { data, error } = await supabase
    .from("trip_messages")
    .select(MESSAGE_SELECT)
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data ?? []) as unknown as MessageWithAuthor[];
}

/**
 * The caller's own last-seen marks. RLS returns only their rows, so no
 * member filter is needed here — and no read receipts are available to
 * anyone even if one were asked for.
 */
export async function getMyThreadReads(
  supabase: SupabaseClient,
  tripId: string,
): Promise<ThreadRead[]> {
  const { data, error } = await supabase
    .from("trip_thread_reads")
    .select("*")
    .eq("trip_id", tripId);

  if (error) throw error;
  return (data ?? []) as ThreadRead[];
}

export async function postMessage(
  supabase: SupabaseClient,
  tripId: string,
  body: string,
  anchor: { itemId?: string | null; askId?: string | null; mealId?: string | null },
): Promise<void> {
  const { error } = await supabase.rpc("post_message", {
    p_trip_id: tripId,
    p_body: body,
    p_item_id: anchor.itemId ?? null,
    p_ask_id: anchor.askId ?? null,
    p_meal_id: anchor.mealId ?? null,
  });
  if (error) throw error;
}

export async function deleteMessage(
  supabase: SupabaseClient,
  messageId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_message", {
    p_message_id: messageId,
  });
  if (error) throw error;
}

export async function markThreadRead(
  supabase: SupabaseClient,
  tripId: string,
  threadKey: string,
): Promise<void> {
  const { error } = await supabase.rpc("mark_thread_read", {
    p_trip_id: tripId,
    p_thread_key: threadKey,
  });
  if (error) throw error;
}
