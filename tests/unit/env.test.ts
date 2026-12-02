import { describe, expect, it } from "vitest";
import { isDeployed, isProduction, onWorkers } from "@/lib/env";
import { aiProvider, embeddingsProvider, appUrl } from "@/lib/config";
import { authMode, derivedSecret, firstAdminAllowed, setupCodeRequired } from "@/lib/auth/config";
import { ipFrom, limitsOff } from "@/lib/rate-limit";

describe("where Billie runs", () => {
  it("isn't on Workers under Vitest", () => {
    expect(onWorkers()).toBe(false);
  });
  it("is local with no BILLIE_ENV, or development or test", () => {
    for (const BILLIE_ENV of [undefined, "", "development", "test", " Test "]) {
      expect(isDeployed({ BILLIE_ENV }, false)).toBe(false);
      expect(isProduction({ BILLIE_ENV }, false)).toBe(false);
    }
  });
  it("is production with BILLIE_ENV=production, as wrangler.jsonc sets", () => {
    expect(isDeployed({ BILLIE_ENV: "production" }, false)).toBe(true);
    expect(isProduction({ BILLIE_ENV: "production" }, false)).toBe(true);
  });
  it("treats a mistyped BILLIE_ENV as production, never as local", () => {
    expect(isProduction({ BILLIE_ENV: "prod" }, false)).toBe(true);
    expect(isProduction({ BILLIE_ENV: "Production " }, false)).toBe(true);
  });
  it("is production on Workers even if BILLIE_ENV is missing", () => {
    expect(isDeployed({}, true)).toBe(true);
    expect(isProduction({}, true)).toBe(true);
    expect(isProduction({ BILLIE_ENV: "development" }, true)).toBe(true);
  });
  it("lets only an explicit preview relax the production-only rules", () => {
    expect(isDeployed({ BILLIE_ENV: "preview" }, true)).toBe(true);
    expect(isProduction({ BILLIE_ENV: "preview" }, true)).toBe(false);
  });
});

describe("production safety rules", () => {
  const live = { BILLIE_ENV: "production" };
  it("never answers from the fake Claude or fake embeddings", () => {
    expect(aiProvider({ ...live, AI_PROVIDER: "fake" })).toBe("none");
    expect(aiProvider({ ...live, AI_PROVIDER: "fake", ANTHROPIC_API_KEY: "k" })).toBe("anthropic");
    expect(embeddingsProvider({ ...live, EMBEDDINGS_PROVIDER: "fake" })).toBe("none");
    expect(aiProvider({ AI_PROVIDER: "fake" })).toBe("fake");
    expect(aiProvider({ BILLIE_ENV: "preview", AI_PROVIDER: "fake" })).toBe("fake");
  });
  it("never signs anyone in with the local stand-in", () => {
    expect(authMode({ ...live, BILLIE_LOCAL_AUTH: "1" })).toBe("none");
    expect(authMode({ BILLIE_ENV: "preview", BILLIE_LOCAL_AUTH: "1" })).toBe("none");
    expect(authMode({ BILLIE_LOCAL_AUTH: "1" })).toBe("local");
  });
  it("has no fixed fallback secrets and always asks for the set-up code", () => {
    expect(derivedSecret("rate-limit", live)).toBeNull();
    expect(setupCodeRequired(live)).toBe(true);
    expect(firstAdminAllowed("anyone@example.com", live)).toBe(false);
  });
  it("ignores the rate-limit switch", () => {
    expect(limitsOff({ ...live, RATE_LIMIT: "off" })).toBe(false);
    expect(limitsOff({ BILLIE_ENV: "production ", RATE_LIMIT: "off" })).toBe(false);
    expect(limitsOff({ RATE_LIMIT: "off" })).toBe(true);
  });
  it("takes its public address from NEXT_PUBLIC_APP_URL", () => {
    expect(appUrl({ NEXT_PUBLIC_APP_URL: "https://billie.billiechatbot.workers.dev/" })).toBe(
      "https://billie.billiechatbot.workers.dev",
    );
    expect(appUrl({ VERCEL_URL: "billie-teal.vercel.app" })).toBe("http://localhost:3000");
  });
});

describe("the caller's address", () => {
  const h = (init: Record<string, string>) => new Headers(init);
  it("trusts only Cloudflare's header when deployed", () => {
    expect(ipFrom(h({ "cf-connecting-ip": "203.0.113.9", "x-real-ip": "1.1.1.1" }), true)).toBe(
      "203.0.113.9",
    );
    expect(ipFrom(h({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }), true)).toBe(
      "unknown",
    );
  });
  it("reads the usual proxy headers off Cloudflare", () => {
    expect(ipFrom(h({ "x-real-ip": "1.1.1.1" }), false)).toBe("1.1.1.1");
    expect(ipFrom(h({ "x-forwarded-for": "2.2.2.2, 10.0.0.1" }), false)).toBe("2.2.2.2");
    expect(ipFrom(h({}), false)).toBe("unknown");
  });
});
