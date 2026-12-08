import { cookies, headers } from "next/headers";
import {
  REGION_COOKIE,
  regionFromChoice,
  regionFromCountry,
  type Region,
} from "@/lib/region-copy";

export async function requestRegion(
  query: string | string[] | undefined,
): Promise<Region> {
  const explicit = regionFromChoice(Array.isArray(query) ? query[0] : query);
  if (explicit) return explicit;

  const jar = await cookies();
  const remembered = regionFromChoice(jar.get(REGION_COOKIE)?.value);
  if (remembered) return remembered;

  const h = await headers();
  return regionFromCountry(h.get("x-vercel-ip-country"));
}
