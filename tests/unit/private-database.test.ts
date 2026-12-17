import { describe, expect, it } from "vitest";
import { usesPrivateDatabase } from "../../lib/db/private";
const dedicated = {
  BILLIEDB_CONNECTION: "configured",
  SUPABASE_URL: "https://billiedb.umitbozdag.co.uk",
  SUPABASE_PUBLISHABLE_KEY: "x".repeat(32),
  SUPABASE_SECRET_KEY: "y".repeat(40),
};
describe("private database selection", () => {
  it("fails closed in production even with a legacy connection URL", () => {
    expect(() =>
      usesPrivateDatabase({ VERCEL_ENV: "production", BILLIE_PRIVATE_DB: "legacy" }),
    ).toThrow(/Missing production/);
    expect(() =>
      usesPrivateDatabase({ VERCEL_ENV: "production", BILLIE_ISOLATED_DB: "configured" }),
    ).toThrow();
    expect(usesPrivateDatabase(dedicated)).toBe(true);
  });
  it("blocks unintended external targets", () => {
    expect(() =>
      usesPrivateDatabase({ DATABASE_URL: "postgresql://db.example.com/postgres" }),
    ).toThrow();
    expect(() =>
      usesPrivateDatabase({ ...dedicated, SUPABASE_URL: "https://wrong.example.com" }),
    ).toThrow();
    expect(() => usesPrivateDatabase({ ...dedicated, SUPABASE_SECRET_KEY: "" })).toThrow();
  });
  it("keeps local databases available and rejects production secrets in tests", () => {
    expect(usesPrivateDatabase({ VERCEL_ENV: "preview" })).toBe(false);
    for (const key of ["TEST_DATABASE_URL", "E2E_DATABASE_URL", "NODE_ENV"])
      expect(() => usesPrivateDatabase({ ...dedicated, [key]: "test" })).toThrow(
        /disabled in tests/,
      );
  });
});
