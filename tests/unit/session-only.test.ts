import { describe, expect, it } from "vitest";
import { sessionCookieOptions } from "@/lib/auth/session-only";

describe("Remember me unticked", () => {
  const options = { path: "/", httpOnly: true, maxAge: 34_560_000, expires: new Date(0) };

  it("writes session cookies without an expiry, so they end with the browser", () => {
    expect(sessionCookieOptions(options, true)).toEqual({ path: "/", httpOnly: true });
  });

  it("leaves remembered cookies as they are", () => {
    expect(sessionCookieOptions(options, false)).toBe(options);
  });
});
