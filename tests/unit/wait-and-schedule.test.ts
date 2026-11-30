import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WAIT_MINUTES, waitRunOut } from "@/lib/conversations/handover";

const now = new Date("2026-12-01T10:00:00Z");
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

describe("a live chat's wait for the team", () => {
  it("runs out after WAIT_MINUTES", () => {
    expect(waitRunOut({ status: "waiting", handoverAt: minutesAgo(WAIT_MINUTES + 1) }, now)).toBe(
      true,
    );
  });
  it("hasn't run out yet inside WAIT_MINUTES", () => {
    expect(waitRunOut({ status: "waiting", handoverAt: minutesAgo(WAIT_MINUTES - 1) }, now)).toBe(
      false,
    );
  });
  it("only applies to chats still waiting", () => {
    expect(waitRunOut({ status: "live", handoverAt: minutesAgo(30) }, now)).toBe(false);
    expect(waitRunOut({ status: "waiting", handoverAt: null }, now)).toBe(false);
  });
});

describe("Vercel Cron schedule", () => {
  const config = JSON.parse(readFileSync("vercel.json", "utf8")) as {
    crons: { path: string; schedule: string }[];
  };
  it("doesn't sweep every minute, so the database can sleep", () => {
    const jobs = config.crons.find((c) => c.path === "/api/cron/jobs");
    expect(jobs?.schedule).toBe("*/15 * * * *");
  });
  it("still runs the daily work", () => {
    expect(config.crons.some((c) => c.path === "/api/cron/daily")).toBe(true);
  });
});
