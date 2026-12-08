"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { tryAction } from "@/lib/action-errors";
import { deleteOwnAccount } from "@/lib/data/trips";
import { setMyAvatarColor, setMyPreferredName } from "@/lib/data/account";

/**
 * Delete the signed-in user's account: solo-owned trips and no-longer-owned
 * memberships first (delete_own_account, 0023 — re-checks the same
 * ownership-blocks-deletion rule the account page checked to show the
 * button), then the auth identity itself via the Admin API, which is the
 * only thing here that needs the service-role key (deleting auth.users
 * directly from SQL would skip Auth's own session/identity/token cleanup).
 *
 * Order matters: the service-role key is checked *before* any data is
 * touched. Deleting the trip data and then failing to delete the auth
 * identity would leave someone with an empty, undeletable-looking account —
 * confusing and hard to explain. Failing before touching anything is just
 * "try again once this is set up".
 */
export async function setMyColorAction(formData: FormData) {
  // Empty string = back to the per-trip hash colours.
  const color = String(formData.get("color") ?? "").trim() || null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // AccountAppearanceForms mirrors the live preferred-name field into this
  // form, so a tap on a swatch also carries along an in-progress name edit
  // that hasn't hit its own Save yet.
  const preferredNameField = formData.get("preferred_name");

  await tryAction("/account", async () => {
    await setMyAvatarColor(supabase, color);
    if (preferredNameField !== null) {
      await setMyPreferredName(supabase, String(preferredNameField).trim() || null);
    }
  });

  // The colour shows on every trip this account is part of.
  revalidatePath("/", "layout");
  redirect("/account");
}

export async function setPreferredNameAction(formData: FormData) {
  const name = String(formData.get("preferred_name") ?? "").trim() || null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  await tryAction("/account", () => setMyPreferredName(supabase, name));
  redirect("/account");
}

export async function deleteAccountAction() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    redirect(
      "/account?error=" +
        encodeURIComponent(
          "Account deletion isn't fully wired up on this deployment yet — nothing was touched. Try again shortly, or ask whoever runs this to check SUPABASE_SERVICE_ROLE_KEY.",
        ),
    );
  }

  try {
    await deleteOwnAccount(supabase);
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    const message = err instanceof Error ? err.message : "Couldn't delete your account";
    redirect(`/account?error=${encodeURIComponent(message)}`);
  }

  const { error: authError } = await admin.auth.admin.deleteUser(user.id);
  if (authError) {
    redirect(
      "/account?error=" +
        encodeURIComponent(
          "Your trips are gone, but closing the account itself failed — email hello@wepacktogether.com and it'll be finished by hand.",
        ),
    );
  }

  await supabase.auth.signOut();
  redirect("/login?message=" + encodeURIComponent("Your account has been deleted."));
}
