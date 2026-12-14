/** Weather questions and forecasts, as text (pure: see weather.ts for fetching). */

export type Forecast = {
  place: string;
  daily: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    precipitation_probability_max: (number | null)[];
    wind_speed_10m_max: (number | null)[];
  };
};

const WEATHER =
  /\b(weather|forecast|rain|raining|rainy|umbrella|temperature|sunny|snow|snowing|windy|degrees|celsius)\b/i;

/** True when the message asks about the weather. */
export function weatherWords(text: string): boolean {
  return WEATHER.test(text);
}

/** Words after "in"/"at" that aren't a place. */
const NOT_PLACES = new Set([
  "the",
  "this",
  "that",
  "my",
  "our",
  "your",
  "show",
  "event",
  "venue",
  "build",
  "breakdown",
  "may",
  "june",
  "july",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  "celsius",
]);

/** The place a message names ("weather in Birmingham"), if any. */
export function placeIn(text: string): string | null {
  const re =
    /\b(?:in|at|for|near|around)\s+(?:[Tt]he\s+)?([A-Za-z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+){0,2})/g;
  for (const m of text.matchAll(re)) {
    const words = m[1].trim();
    const first = words.split(/\s+/)[0].toLowerCase();
    if (NOT_PLACES.has(first)) continue;
    // A known venue stands for its city: "at the NEC", "at ExCeL".
    const venue = venueCity(words);
    if (venue) return venue;
    // Otherwise only a capitalised word is taken as a place name.
    if (/^[A-Z]/.test(words)) return words;
  }
  return null;
}

/** UK exhibition venues and cities, as found in a show's name. */
const VENUES: [RegExp, string][] = [
  [/\b(excel|olympia|london|kensington|earls court)\b/i, "London"],
  [/\b(nec|birmingham)\b/i, "Birmingham"],
  [/\bmanchester\b/i, "Manchester"],
  [/\b(sec|glasgow)\b/i, "Glasgow"],
  [/\b(edinburgh|eicc)\b/i, "Edinburgh"],
  [/\bliverpool\b/i, "Liverpool"],
  [/\bharrogate\b/i, "Harrogate"],
  [/\bfarnborough\b/i, "Farnborough"],
  [/\btelford\b/i, "Telford"],
  [/\bcardiff\b/i, "Cardiff"],
  [/\bbelfast\b/i, "Belfast"],
  [/\bleeds\b/i, "Leeds"],
  [/\bbristol\b/i, "Bristol"],
];

/** Where the venue cities are, so their forecast needs no place lookup. */
export const CITY_AT: Record<string, { latitude: number; longitude: number }> = {
  London: { latitude: 51.5085, longitude: 0.0295 }, // ExCeL
  Birmingham: { latitude: 52.4537, longitude: -1.7186 }, // NEC
  Manchester: { latitude: 53.4763, longitude: -2.2468 },
  Glasgow: { latitude: 55.8607, longitude: -4.2875 },
  Edinburgh: { latitude: 55.9467, longitude: -3.2104 },
  Liverpool: { latitude: 53.3962, longitude: -2.9908 },
  Harrogate: { latitude: 53.9935, longitude: -1.5418 },
  Farnborough: { latitude: 51.2777, longitude: -0.7742 },
  Telford: { latitude: 52.6766, longitude: -2.4469 },
  Cardiff: { latitude: 51.4816, longitude: -3.1791 },
  Belfast: { latitude: 54.5973, longitude: -5.9301 },
  Leeds: { latitude: 53.8008, longitude: -1.5491 },
  Bristol: { latitude: 51.4545, longitude: -2.5879 },
};

/** The city a show's name or a venue points to ("UKCW London 2027" → London). */
export function venueCity(text: string): string | null {
  for (const [re, city] of VENUES) if (re.test(text)) return city;
  return null;
}

const CODES: [number[], string][] = [
  [[0], "clear sky"],
  [[1, 2], "mostly sunny"],
  [[3], "cloudy"],
  [[45, 48], "fog"],
  [[51, 53, 55, 56, 57], "drizzle"],
  [[61, 80], "light rain"],
  [[63, 81], "rain"],
  [[65, 82], "heavy rain"],
  [[66, 67], "freezing rain"],
  [[71, 73, 85], "snow"],
  [[75, 86], "heavy snow"],
  [[77], "snow grains"],
  [[95, 96, 99], "thunderstorms"],
];

function described(code: number | null): string {
  if (code === null) return "no outlook";
  return CODES.find(([codes]) => codes.includes(code))?.[1] ?? "mixed weather";
}

const round = (n: number | null) => (n === null ? "?" : String(Math.round(n)));

/** The forecast as the passage Claude answers from. */
export function forecastText(f: Forecast, now = new Date()): string {
  const d = f.daily;
  const fetched = now.toLocaleString("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const days = d.time.map((day, i) => {
    const label = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
      timeZone: "Europe/London",
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    return `${label}: ${described(d.weather_code[i])}, ${round(d.temperature_2m_min[i])}°C to ${round(d.temperature_2m_max[i])}°C, ${round(d.precipitation_probability_max[i])}% chance of rain, wind up to ${round(d.wind_speed_10m_max[i])} mph`;
  });
  return [
    `Weather forecast for ${f.place}, from Open-Meteo, fetched ${fetched} UK time. It covers ${d.time[0]} to ${d.time.at(-1)} only; there is no forecast for later dates.`,
    ...days,
  ].join("\n");
}
