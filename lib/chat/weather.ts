import "server-only";
import { aiProvider } from "@/lib/config";
import type { PromptPassage } from "@/lib/ai/prompts";
import {
  CITY_AT,
  placeIn,
  venueCity,
  weatherWords,
  type Forecast,
  forecastText,
} from "./weather-text";

/**
 * Weather questions get a real forecast from Open-Meteo (free, no key or
 * account), given to Claude as one more passage. The place is the one they
 * name, or the event's city when the show's name says it.
 */

const GEOCODE = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST = "https://api.open-meteo.com/v1/forecast";
const TIMEOUT_MS = 4000;
const KEEP_MS = 30 * 60_000;

const cache = new Map<string, { at: number; passage: PromptPassage | null }>();

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`weather service said ${res.status}`);
  return res.json();
}

type Place = { name: string; country: string; latitude: number; longitude: number };

async function findPlace(name: string): Promise<Place | null> {
  const known = CITY_AT[name];
  if (known) return { name, country: "United Kingdom", ...known };
  const url = `${GEOCODE}?name=${encodeURIComponent(name)}&count=1&language=en&format=json`;
  const body = (await getJson(url)) as { results?: Place[] };
  const hit = body.results?.[0];
  return hit && Number.isFinite(hit.latitude) && Number.isFinite(hit.longitude) ? hit : null;
}

async function forecastFor(place: Place): Promise<Forecast> {
  const q = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    daily:
      "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max",
    wind_speed_unit: "mph",
    timezone: "Europe/London",
    forecast_days: "14",
  });
  const body = (await getJson(`${FORECAST}?${q}`)) as { daily?: Forecast["daily"] };
  if (!body.daily?.time?.length) throw new Error("no forecast in the reply");
  return { place: `${place.name}, ${place.country}`, daily: body.daily };
}

const FAKE: Forecast = {
  place: "London, United Kingdom",
  daily: {
    time: ["2027-05-10", "2027-05-11"],
    weather_code: [61, 1],
    temperature_2m_max: [16, 19],
    temperature_2m_min: [9, 10],
    precipitation_probability_max: [80, 10],
    wind_speed_10m_max: [14, 8],
  },
};

/**
 * The forecast passage for a weather question, or null when it isn't one, no
 * place is known, or the weather service doesn't answer (the prompt then says
 * Billie can't get the forecast).
 */
export async function weatherPassage(
  question: string,
  show: { showName: string; name: string },
  now = new Date(),
): Promise<PromptPassage | null> {
  if (!weatherWords(question)) return null;
  const name = placeIn(question) ?? venueCity(`${show.showName} ${show.name}`);
  if (!name) return null;
  const key = name.toLowerCase();
  const kept = cache.get(key);
  if (kept && now.getTime() - kept.at < KEEP_MS) return kept.passage;
  let passage: PromptPassage | null = null;
  try {
    const forecast =
      aiProvider() === "fake"
        ? FAKE
        : await findPlace(name).then((p) => (p ? forecastFor(p) : null));
    if (forecast)
      passage = {
        sourceId: "",
        sourceTitle: "Weather forecast (Open-Meteo)",
        label: forecast.place,
        text: forecastText(forecast, now),
        kind: "web",
      };
  } catch (err) {
    console.error("weather unavailable", err instanceof Error ? err.message : err);
    return null; // not kept: the next question tries again
  }
  if (cache.size > 200) cache.clear();
  cache.set(key, { at: now.getTime(), passage });
  return passage;
}
