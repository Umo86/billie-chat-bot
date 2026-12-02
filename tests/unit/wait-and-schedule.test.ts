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
