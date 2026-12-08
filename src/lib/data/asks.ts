import type { SupabaseClient } from "@supabase/supabase-js";
import type { AskWithPeople, AskDirection, AskKind } from "@/types/models";

// Two FKs point at trip_members (posted_by, resolved_by), so each embed names
// its constraint explicitly — PostgREST can't guess which relationship.
const ASK_SELECT = `
  *,
  poster:trip_members!trip_asks_posted_by_fkey ( id, display_name, subgroup_id, avatar_color ),
  resolver:trip_members!trip_asks_resolved_by_fkey ( id, display_name )
`;

export async function getAsks(
  supabase: SupabaseClient,
  tripId: string,
): Promise<AskWithPeople[]> {
  const { data, error } = await supabase
    .from("trip_asks")
    .select(ASK_SELECT)
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data ?? []) as unknown as AskWithPeople[];
}

export async function postAsk(
  supabase: SupabaseClient,
  tripId: string,
  direction: AskDirection,
  kind: AskKind,
  title: string,
  quantity: number | null,
  note: string | null,
): Promise<void> {
  const { error } = await supabase.rpc("post_ask", {
    p_trip_id: tripId,
    p_direction: direction,
    p_kind: kind,
    p_title: title,
    p_quantity: quantity,
    p_note: note,
  });
  if (error) throw error;
}

export async function closeAsk(
  supabase: SupabaseClient,
  askId: string,
): Promise<void> {
  const { error } = await supabase.rpc("close_ask", { p_ask_id: askId });
  if (error) throw error;
}

export async function resolveAsk(
  supabase: SupabaseClient,
  askId: string,
  /** Whole-group list to drop a thing onto; ignored for a capacity ask. */
  listId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc("resolve_ask", {
    p_ask_id: askId,
    p_list_id: listId,
  });
  if (error) throw error;
}
