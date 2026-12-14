import { describe, expect, it } from "vitest";
import { forecastText, placeIn, venueCity, weatherWords } from "@/lib/chat/weather-text";
import { weatherPassage } from "@/lib/chat/weather";
import { offTopicLine } from "@/lib/chat/safety";

describe("weather questions", () => {
  it("are spotted", () => {
    expect(weatherWords("What's the weather like at the show?")).toBe(true);
    expect(weatherWords("Will it rain on Tuesday?")).toBe(true);
    expect(weatherWords("Do I need an umbrella?")).toBe(true);
    expect(weatherWords("When does build-up start?")).toBe(false);
    expect(weatherWords("Where is the training room?")).toBe(false);
  });

  it("find the place they name, or the venue's city", () => {
    expect(placeIn("weather in Birmingham tomorrow")).toBe("Birmingham");
    expect(placeIn("will it rain at the NEC?")).toBe("Birmingham");
    expect(placeIn("weather in london")).toBe("London");
    expect(placeIn("Weather in Istanbul next week")).toBe("Istanbul");
    expect(placeIn("will it rain at the show on Monday?")).toBeNull();
    expect(venueCity("UKCW London 2027 UK Construction Week")).toBe("London");
    expect(venueCity("Stone & Surface Show Birmingham")).toBe("Birmingham");
    expect(venueCity("Futurebuild")).toBeNull();
  });

  it("turn a forecast into a passage with its dates and source", () => {
    const text = forecastText(
      {
        place: "London, United Kingdom",
        daily: {
          time: ["2027-05-10"],
          weather_code: [61],
          temperature_2m_max: [16.4],
          temperature_2m_min: [8.6],
          precipitation_probability_max: [80],
          wind_speed_10m_max: [14.2],
        },
      },
      new Date("2027-05-10T09:00:00Z"),
    );
    expect(text).toMatch(/^Weather forecast for London, United Kingdom, from Open-Meteo/);
    expect(text).toMatch(/covers 2027-05-10 to 2027-05-10 only/);
    expect(text).toMatch(
      /Mon 10 May: light rain, 9°C to 16°C, 80% chance of rain, wind up to 14 mph/,
    );
  });

  it("get a forecast passage only for weather questions with a known place", async () => {
    const show = { showName: "UKCW London 2027", name: "Exhibitor Help" };
    expect(await weatherPassage("When does build-up start?", show)).toBeNull();
    const p = await weatherPassage("Will it rain?", show);
    expect(p?.sourceTitle).toBe("Weather forecast (Open-Meteo)");
    expect(p?.text).toMatch(/London/);
    expect(
      await weatherPassage("Will it rain?", { showName: "Futurebuild", name: "Help" }),
    ).toBeNull();
  });
});

describe("questions that aren't about the event", () => {
  it("get a fixed reply", () => {
    expect(offTopicLine("UKCW London 2027")).toBe(
      "Sorry, this isn't event related, so I'm unable to help with that. I can answer questions about UKCW London 2027, or the weather while you're here.",
    );
    expect(offTopicLine("")).toMatch(/questions about the show/);
  });
});
