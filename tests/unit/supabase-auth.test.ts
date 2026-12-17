import { describe, expect, it } from "vitest";
import { authMode, authProblem, sessionAllowed } from "@/lib/auth/config";
import { passwordTime } from "@/lib/auth/supabase-config";

const link = {
  email: "admin@example.com",
  supabaseId: "7dec7065-75b2-4347-ba7b-a2cc80dc7239",
  legacyId: "e610afcd-43ce-47c4-945f-3e7c1a651c96",
};
const token = (method: string) => {
  const claims = {
    role: "authenticated",
    sub: link.supabaseId,
    iat: 1000,
    amr: [{ method, timestamp: 100 }],
  };
  return "header." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".signature";
};

describe("Supabase staff sign-in", () => {
  it("fails closed when a selected Supabase configuration is invalid", () => {
    const env = { SUPABASE_URL: "https://example.com", SUPABASE_PUBLISHABLE_KEY: "x".repeat(40) };
    expect(authMode(env)).toBe("supabase");
    expect(authProblem(env)).toBeTruthy();
    env.SUPABASE_URL = "https://billiedb.umitbozdag.co.uk";
    expect(authProblem(env)).toBeNull();
  });
  it("rejects recovery tokens, wrong subjects and stale refreshed sessions", () => {
    expect(passwordTime(token("recovery"), link.supabaseId)).toBeNull();
    expect(passwordTime(token("password"), link.legacyId)).toBeNull();
    const when = passwordTime(token("password"), link.supabaseId);
    expect(when).toEqual(new Date(100000));
    expect(sessionAllowed(new Date(990000), when)).toBe(false);
  });
});
