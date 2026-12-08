import type { SupabaseClient } from "@supabase/supabase-js";

// Account-level personalisation (0069): the preferred name, the chosen
// avatar colour, and the private lifetime stats. All reads are plain
// RLS-scoped selects or granted RPCs; writes go through RPCs like every
// other mutation in the app.

export interface AccountProfile {
  user_id: string;
  preferred_name: string | null;
  intro_seen_at: string | null;
}

export interface LifetimeStats {
  trips_count: number;
  events_count: number;
  items_brought: number;
  spares_offered: number;
  lent_count: number;
  asks_met: number;
}

export async function getMyProfile(
  supabase: SupabaseClient,
): Promise<AccountProfile | null> {
  const { data, error } = await supabase
    .from("account_profiles")
    .select("user_id, preferred_name, intro_seen_at")
    .maybeSingle();
  if (error) throw error;
  return (data as AccountProfile | null) ?? null;
}

/**
 * The account's chosen colour, if any. The setter fans out across every row
 * the account holds, so any non-null row is the answer; null means they've
 * never chosen and each trip shows its own hash colour.
 */
export async function getMyAvatarColor(
  supabase: SupabaseClient,
  userId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("trip_members")
    .select("avatar_color")
    .eq("user_id", userId)
    .not("avatar_color", "is", null)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data?.avatar_color as string | null) ?? null;
}

export async function getMyLifetimeStats(
  supabase: SupabaseClient,
): Promise<LifetimeStats> {
  const { data, error } = await supabase.rpc("my_lifetime_stats");
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as LifetimeStats | null;
  return (
    row ?? {
      trips_count: 0,
      events_count: 0,
      items_brought: 0,
      spares_offered: 0,
      lent_count: 0,
      asks_met: 0,
    }
  );
}

export async function setMyAvatarColor(
  supabase: SupabaseClient,
  color: string | null,
): Promise<void> {
  const { error } = await supabase.rpc("set_my_avatar_color", {
    p_color: color,
  });
  if (error) throw error;
}

export async function setMyPreferredName(
  supabase: SupabaseClient,
  name: string | null,
): Promise<void> {
  const { error } = await supabase.rpc("set_my_preferred_name", {
    p_name: name,
  });
  if (error) throw error;
}
