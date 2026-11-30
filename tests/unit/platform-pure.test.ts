import { afterEach, describe, expect, it, vi } from "vitest";
import { cloudflareContext, isProduction, onCloudflare } from "@/lib/platform";
import { aiProvider, embeddingsProvider } from "@/lib/config";
import { authMode } from "@/lib/auth/config";

const KEY = Symbol.for("__cloudflare-context__");

describe("where Billie runs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as Record<symbol, unknown>)[KEY];
  });

  it("knows Cloudflare's runtime by its user agent", () => {
    expect(onCloudflare()).toBe(false);
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    expect(onCloudflare()).toBe(true);
  });

  it("reads this request's bindings, and refuses outside one", () => {
    expect(() => cloudflareContext()).toThrow(/Not inside a Cloudflare request/);
    const ctx = {};
    (globalThis as Record<symbol, unknown>)[KEY] = { env: { FILES: {} }, ctx };
    expect(cloudflareContext().ctx).toBe(ctx);
  });

  it("treats Vercel production and APP_ENV=production as live", () => {
    expect(isProduction({ VERCEL_ENV: "production" })).toBe(true);
    expect(isProduction({ APP_ENV: "production" })).toBe(true);
    expect(isProduction({ VERCEL_ENV: "preview", APP_ENV: "test" })).toBe(false);
  });

  it("never lets the stand-ins run live on Cloudflare", () => {
    const live = { APP_ENV: "production", AI_PROVIDER: "fake", EMBEDDINGS_PROVIDER: "fake" };
    expect(aiProvider(live)).toBe("none");
    expect(embeddingsProvider(live)).toBe("none");
    expect(authMode({ APP_ENV: "production", BILLIE_LOCAL_AUTH: "1" })).toBe("none");
    expect(authMode({ APP_ENV: "test", BILLIE_LOCAL_AUTH: "1" })).toBe("local");
  });
});
