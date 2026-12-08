import { cookies } from "next/headers";

export const GUEST_COOKIE = "wpt_guest_secret";

export function mintGuestSecret(): string {
  return crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
}

export async function readGuestSecret(): Promise<string | null> {
  const jar = await cookies();
  const value = jar.get(GUEST_COOKIE)?.value ?? "";
  return value.length >= 32 && value.length <= 128 ? value : null;
}

export async function clearGuestSecret(): Promise<void> {
  const jar = await cookies();
  jar.delete(GUEST_COOKIE);
}

export async function writeGuestSecret(secret: string): Promise<void> {
  const jar = await cookies();
  jar.set(GUEST_COOKIE, secret, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
    secure: process.env.NODE_ENV === "production",
  });
}
