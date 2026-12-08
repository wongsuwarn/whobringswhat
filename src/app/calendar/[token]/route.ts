import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { previewTripByToken } from "@/lib/data/trips";
import { buildTripIcs } from "@/lib/ics";

/**
 * "Add to calendar" — the one retention hook consistent with /trust's promise
 * of no re-engagement email: a self-owned reminder that lands at departure
 * week with zero tracking. Keyed by share_token like /join/[token], not a
 * session — a calendar file is a direct download a member might forward on,
 * same trust tier as the invite link itself, not a new capability.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const supabase = await createClient();

  let preview;
  try {
    preview = await previewTripByToken(supabase, token);
  } catch {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  if (!preview || (!preview.start_date && !preview.end_date)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const ics = buildTripIcs(preview);
  const filename = `${preview.name.replace(/[^\w\- ]+/g, "").trim() || "trip"}.ics`;

  return new NextResponse(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
