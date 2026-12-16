import { describe, expect, it } from "vitest";
import { usesPrivateDatabase } from "../../lib/db/private";
describe("private database selection", () => {
  it("fails closed in production even with a legacy connection URL", () => {
    expect(() =>
      usesPrivateDatabase({ VERCEL_ENV: "production", DATABASE_URL: "postgres://unused" }),
    ).toThrow(/Missing production/);
    expect(usesPrivateDatabase({ VERCEL_ENV: "production", BILLIE_PRIVATE_DB: "configured" })).toBe(
      true,
    );
  });
  it("keeps local databases available and rejects production secrets in tests", () => {
    expect(usesPrivateDatabase({ VERCEL_ENV: "preview" })).toBe(false);
    for (const key of ["TEST_DATABASE_URL", "E2E_DATABASE_URL", "NODE_ENV"])
      expect(() => usesPrivateDatabase({ BILLIE_PRIVATE_DB: "configured", [key]: "test" })).toThrow(
        /disabled in tests/,
      );
  });
});
