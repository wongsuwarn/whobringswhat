import type { DatePrecision } from "@/types/models";
import { isSingleDay, isWithinForecastWindow } from "@/lib/dates";

export type WeatherAtTime = {
  code: number; // WMO weather code
  temp: number; // °C, rounded
};

export type WeatherDay = {
  date: string; // "YYYY-MM-DD"
  code: number; // WMO weather code
  tempMin: number; // °C, rounded
  tempMax: number;
  // Only set for a single-day trip/event with a start_time — the forecast
  // for that specific hour, to show instead of the day's full min/max range.
  atTime?: WeatherAtTime | null;
};

export type TripWeather = {
  days: WeatherDay[];
};

const FETCH_TIMEOUT_MS = 2000;

/**
 * Postcode -> coordinates via postcodes.io (free, keyless, UK-only).
 * Open-Meteo's own geocoding endpoint is a place-name search and does not
 * resolve postcodes, so this is a separate service from the forecast one.
 * Null on anything but a clean match — bad postcode, network error, timeout.
 *
 * Exported because the destination map thumbnail (`/map/[postcode]`) needs
 * the same answer: one postcode-resolving service for the whole app, one
 * shared `fetch` cache entry, and one line about it on /trust and /privacy.
 */
export async function geocodePostcode(
  postcode: string,
): Promise<{ lat: number; lon: number } | null> {
  try {
    const res = await fetch(
      `https://api.postcodes.io/postcodes/${encodeURIComponent(postcode.replace(/\s+/g, ""))}`,
      {
        next: { revalidate: 60 * 60 * 24 * 30 }, // coordinates for a postcode never change
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
    );
    if (!res.ok) return null;
    const body = await res.json();
    if (typeof body?.result?.latitude !== "number" || typeof body?.result?.longitude !== "number") {
      return null;
    }
    return { lat: body.result.latitude, lon: body.result.longitude };
  } catch {
    return null;
  }
}

type HourlyForecast = {
  times: string[]; // local ISO "YYYY-MM-DDTHH:MM", from timezone=auto
  codes: (number | null)[];
  temps: (number | null)[];
};

/**
 * Finds the hourly entry closest to `targetTime` on `targetDate` and returns
 * its rounded reading, or null if that date isn't in the hourly series (or
 * that entry came back with nulls, same edge-of-model-range gap as daily).
 * A pure function so the "nearest hour" matching is unit-testable without a
 * network call.
 */
export function pickHourlyForTime(
  hourly: HourlyForecast,
  targetDate: string, // "YYYY-MM-DD"
  targetTime: string, // "HH:MM" or "HH:MM:SS"
): { code: number; temp: number } | null {
  const [hStr, mStr] = targetTime.split(":");
  const targetMinutes = Number(hStr) * 60 + Number(mStr ?? 0);
  if (Number.isNaN(targetMinutes)) return null;

  let bestIndex = -1;
  let bestDiff = Infinity;
  for (let i = 0; i < hourly.times.length; i++) {
    const t = hourly.times[i];
    if (!t.startsWith(targetDate)) continue;
    const [th, tm] = t.slice(11).split(":").map(Number);
    const diff = Math.abs(th * 60 + tm - targetMinutes);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIndex = i;
    }
  }
  if (bestIndex === -1) return null;

  const code = hourly.codes[bestIndex];
  const temp = hourly.temps[bestIndex];
  if (code == null || temp == null) return null;
  return { code, temp: Math.round(temp) };
}

/**
 * Daily (and, when requested, hourly) forecast via Open-Meteo (free,
 * keyless, ~16 days out) — one request covers both, at no extra cost or
 * auth. `timezone=auto` buckets days/hours by the destination's own civil
 * calendar, so the returned dates/times line up with stored trip dates
 * without extra timezone arithmetic here. The final day or two of the
 * window sometimes comes back with nulls (edge of the model's range) —
 * those are dropped rather than rendered as a broken "null°C".
 */
async function fetchForecast(
  lat: number,
  lon: number,
  includeHourly: boolean,
): Promise<{ days: WeatherDay[]; hourly: HourlyForecast | null } | null> {
  try {
    const hourlyParam = includeHourly ? "&hourly=temperature_2m,weather_code" : "";
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=16` +
        hourlyParam,
      {
        next: { revalidate: 60 * 60 * 3 },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
    );
    if (!res.ok) return null;
    const body = await res.json();
    const dates: string[] = body?.daily?.time ?? [];
    const codes: (number | null)[] = body?.daily?.weather_code ?? [];
    const maxes: (number | null)[] = body?.daily?.temperature_2m_max ?? [];
    const mins: (number | null)[] = body?.daily?.temperature_2m_min ?? [];

    const days: WeatherDay[] = [];
    for (let i = 0; i < dates.length; i++) {
      const code = codes[i];
      const max = maxes[i];
      const min = mins[i];
      if (code == null || max == null || min == null) continue;
      days.push({
        date: dates[i],
        code,
        tempMax: Math.round(max),
        tempMin: Math.round(min),
      });
    }

    const hourly: HourlyForecast | null = includeHourly
      ? {
          times: body?.hourly?.time ?? [],
          codes: body?.hourly?.weather_code ?? [],
          temps: body?.hourly?.temperature_2m ?? [],
        }
      : null;

    return { days, hourly };
  } catch {
    return null;
  }
}

/**
 * Everything a trip header needs to show a forecast, or null if it shouldn't
 * show one at all: wrong date precision, no postcode, outside the forecast
 * window, or any fetch failure along the way. Guard order runs cheapest and
 * most decisive first, so the common case (a trip that doesn't qualify)
 * never makes a network call.
 */
export async function getTripWeather(trip: {
  start_date: string | null;
  end_date: string | null;
  date_precision: DatePrecision;
  postcode: string | null;
  start_time?: string | null;
}): Promise<TripWeather | null> {
  if (trip.date_precision !== "day") return null;
  if (!trip.postcode) return null;
  if (!isWithinForecastWindow(trip.start_date, trip.end_date)) return null;

  const coords = await geocodePostcode(trip.postcode);
  if (!coords) return null;

  // A specific hour only means something for a single-day trip/event — a
  // multi-day trip's start_time isn't "the weather", it's just when packing
  // starts, so this never asks for (or shows) hourly data for one of those.
  const wantsHourly = isSingleDay(trip) && Boolean(trip.start_time);

  const forecast = await fetchForecast(coords.lat, coords.lon, wantsHourly);
  if (!forecast) return null;

  const from = trip.start_date!;
  const to = trip.end_date ?? trip.start_date!;
  const days = forecast.days
    .filter((d) => d.date >= from && d.date <= to)
    .map((d) => {
      if (!wantsHourly || !forecast.hourly || !trip.start_time) return d;
      const at = pickHourlyForTime(forecast.hourly, d.date, trip.start_time);
      if (!at) return d;
      return { ...d, atTime: { code: at.code, temp: at.temp } };
    });
  if (days.length === 0) return null;

  return { days };
}

const WEATHER_PHRASES: Record<number, string> = {
  0: "clear",
  1: "mostly clear",
  2: "partly cloudy",
  3: "cloudy",
  45: "foggy",
  48: "foggy",
  51: "drizzle",
  53: "drizzle",
  55: "drizzle",
  56: "freezing drizzle",
  57: "freezing drizzle",
  61: "light rain",
  63: "rain",
  65: "heavy rain",
  66: "freezing rain",
  67: "freezing rain",
  71: "light snow",
  73: "snow",
  75: "heavy snow",
  77: "snow",
  80: "showers",
  81: "showers",
  82: "heavy showers",
  85: "snow showers",
  86: "snow showers",
  95: "thunderstorms",
  96: "thunderstorms",
  99: "thunderstorms",
};

/** Plain British word or two for a WMO weather code. */
export function weatherPhrase(code: number): string {
  return WEATHER_PHRASES[code] ?? "unsettled";
}
