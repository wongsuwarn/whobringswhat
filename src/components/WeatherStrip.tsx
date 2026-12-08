import { weatherPhrase, type TripWeather } from "@/lib/weather";

function parseLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** "YYYY-MM-DD" for today, built from local fields (not toISOString, which
 *  can land on the wrong day for timezones ahead of UTC). */
function todayStr(): string {
  const now = new Date();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${m}-${d}`;
}

function shortWeekday(dateStr: string): string {
  return parseLocal(dateStr).toLocaleDateString("en-GB", { weekday: "short" });
}

/**
 * A quiet, single-line forecast for a trip within its window: "Rain expected
 * Sat, 9–15°C" for one day, or "Fri sunny 14–18°C, Sat rain 9–15°C" for a few.
 * Capped at 3 days even on a longer trip — forecasts further out aren't
 * reliable enough to plan packing around, and the point is a passing detail,
 * not a standalone forecast widget.
 */
export function WeatherStrip({ weather }: { weather: TripWeather }) {
  const today = todayStr();
  const days = weather.days.filter((d) => d.date >= today).slice(0, 3);
  if (days.length === 0) return null;

  if (days.length === 1) {
    const [d] = days;
    const label = d.date === today ? "today" : shortWeekday(d.date);
    // A single-day trip/event with a start_time has one specific hour worth
    // planning around, not the whole day's swing — show that instead of the
    // min/max range.
    if (d.atTime) {
      return (
        <p className="mt-0.5 text-[13px] text-muted">
          {d.atTime.temp}°C, {weatherPhrase(d.atTime.code)}
        </p>
      );
    }
    return (
      <p className="mt-0.5 text-[13px] text-muted">
        {capitalize(weatherPhrase(d.code))} expected {label}, {d.tempMin}–{d.tempMax}
        °C
      </p>
    );
  }

  return (
    <p className="mt-0.5 text-[13px] text-muted">
      {days
        .map((d) => {
          const label = d.date === today ? "today" : shortWeekday(d.date);
          return `${label} ${weatherPhrase(d.code)} ${d.tempMin}–${d.tempMax}°C`;
        })
        .join(", ")}
    </p>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
