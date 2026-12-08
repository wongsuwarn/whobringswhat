"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createDinner, createTrip } from "@/lib/data/trips";
import { normaliseTripDates } from "@/lib/dates";
import { suggestTripName } from "@/lib/trip-name";

export async function createTripAction(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const when = normaliseTripDates({
    precision: String(formData.get("date_precision") ?? "day"),
    start: String(formData.get("start_date") ?? ""),
    end: String(formData.get("end_date") ?? ""),
    month: String(formData.get("when_month") ?? ""),
    year: String(formData.get("when_year") ?? ""),
  });

  const location = String(formData.get("location") ?? "").trim() || null;
  const postcode = String(formData.get("postcode") ?? "").trim() || null;
  const type = String(formData.get("type") ?? "").trim() || null;
  const kind = formData.get("kind") === "event" ? "event" : "trip";
  // Only meaningful for a same-day event; the field isn't shown otherwise, so
  // it arrives empty and stays null.
  const startTime = String(formData.get("start_time") ?? "").trim() || null;

  // An event is a single day — it has one date field, so mirror it into end.
  if (kind === "event") when.end_date = when.start_date;

  // Left blank on purpose is the common case: name it from what they did say,
  // and remember that we did — see trips.name_is_auto (0017).
  const typed = String(formData.get("name") ?? "").trim();
  const name =
    typed ||
    suggestTripName({
      location,
      type,
      start_date: when.start_date,
      end_date: when.end_date,
      precision: when.precision,
      kind,
    });

  if (!name) {
    redirect(
      "/trips/new?" +
        (kind === "event" ? "kind=event&" : "") +
        "error=" +
        encodeURIComponent(
          "Give it a name, or a location, type or date to name it from.",
        ),
    );
  }

  const trip = await createTrip(supabase, {
    name,
    type,
    location,
    postcode,
    kind,
    start_time: startTime,
    start_date: when.start_date,
    end_date: when.end_date,
    date_precision: when.precision,
    name_is_auto: !typed,
    display_name:
      String(formData.get("display_name") ?? "").trim() ||
      user.email ||
      "Trip owner",
  });

  redirect(`/trips/${trip.id}`);
}

export async function createDinnerAction(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Stay on the public path. /trips/new?kind=dinner still renders the form,
  // but a signed-out submit must not put that URL back in the address bar.
  if (!user) redirect("/login?next=/dinners/new");

  const idea = String(formData.get("idea") ?? "").trim();
  const venue = String(formData.get("venue") ?? "").trim();
  const startDate = String(formData.get("start_date") ?? "").trim();
  const startTime = String(formData.get("start_time") ?? "").trim();
  const maxRaw = String(formData.get("max_headcount") ?? "").trim();
  const notes = String(formData.get("venue_notes") ?? "").trim();
  const ovenRaw = String(formData.get("oven_count") ?? "").trim();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const oven = ovenRaw === "" ? 2 : Number.parseInt(ovenRaw, 10);
  const max = maxRaw === "" ? null : Number.parseInt(maxRaw, 10);

  const echo = new URLSearchParams();
  if (idea) echo.set("idea", idea);
  if (venue) echo.set("venue", venue);
  if (startDate) echo.set("start_date", startDate);
  if (startTime) echo.set("start_time", startTime);
  if (maxRaw) echo.set("max_headcount", maxRaw);
  if (notes) echo.set("venue_notes", notes);
  if (ovenRaw) echo.set("oven_count", ovenRaw);
  if (displayName) echo.set("display_name", displayName);

  const fail = (message: string) => {
    echo.set("error", message);
    redirect(`/dinners/new?${echo.toString()}`);
  };

  if (!idea) fail("An idea is enough to start — what are you gathering for?");
  if (!venue) fail("Where is it?");
  if (!Number.isInteger(oven) || oven < 0) fail("Oven count needs to be a number.");
  if (max !== null && (!Number.isInteger(max) || max < 1)) {
    fail("Max headcount needs to be at least 1, or left blank.");
  }

  const trip = await createDinner(supabase, {
    idea,
    venue,
    start_date: startDate || null,
    start_time: startTime || null,
    max_headcount: max,
    venue_notes: notes || null,
    oven_count: oven,
    display_name: displayName || user.email || "Host",
  });
  redirect(`/trips/${trip.id}`);
}
