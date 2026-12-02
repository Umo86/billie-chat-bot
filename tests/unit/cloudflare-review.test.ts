import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authMode,
  deployed,
  derivedSecret,
  firstAdminAllowed,
  setupCodeRequired,
} from "@/lib/auth/config";
import { sessionFromClaims, sessionStart } from "@/lib/auth/supabase-claims";
import { classify } from "@/lib/auth/supabase-errors";

/** A live Cloudflare deployment: not Vercel, but APP_ENV=production (wrangler.jsonc). */
const CLOUDFLARE_LIVE = { APP_ENV: "production" };

describe("a live Cloudflare deployment is treated like Vercel", () => {
  it("counts as deployed", () => {
    expect(deployed(CLOUDFLARE_LIVE)).toBe(true);
    expect(deployed({ VERCEL: "1" })).toBe(true);
    expect(deployed({})).toBe(false);
    expect(deployed({ APP_ENV: "test" })).toBe(false);
  });

  it("never uses the fixed local key, even without CRON_SECRET", () => {
    expect(derivedSecret("chat-frame", CLOUDFLARE_LIVE)).toBeNull();
    expect(derivedSecret("chat-frame", {})).toMatch(/not-for-production/);
    expect(
      derivedSecret("chat-frame", { ...CLOUDFLARE_LIVE, CRON_SECRET: "s".repeat(32) }),
    ).toMatch(/^[0-9a-f]{64}$/);
  });

  it("asks for the set-up code and FIRST_ADMIN_EMAIL before anyone becomes admin", () => {
    expect(setupCodeRequired(CLOUDFLARE_LIVE)).toBe(true);
    expect(firstAdminAllowed("anyone@example.com", CLOUDFLARE_LIVE)).toBe(false);
    expect(
      firstAdminAllowed("umit@media10.com", {
        ...CLOUDFLARE_LIVE,
        FIRST_ADMIN_EMAIL: "umit@media10.com",
      }),
    ).toBe(true);
    // Locally, as before.
    expect(setupCodeRequired({})).toBe(false);
    expect(firstAdminAllowed("anyone@example.com", {})).toBe(true);
  });

  it("refuses the test sign-in stand-in", () => {
    expect(authMode({ ...CLOUDFLARE_LIVE, BILLIE_LOCAL_AUTH: "1" })).toBe("none");
    expect(authMode({ BILLIE_LOCAL_AUTH: "1" })).toBe("local");
  });
});

describe("Supabase sessions from verified token claims", () => {
  const claims = {
    sub: "1f2e3d4c-0000-4000-8000-000000000001",
    email: "Priya@Media10.test ",
    user_metadata: { name: "Priya Shah" },
    amr: [
      { method: "password", timestamp: 1_764_500_000 },
      { method: "otp", timestamp: 1_764_600_000 },
    ],
  };

  it("takes the person and the session's first sign-in time", () => {
    expect(sessionFromClaims(claims)).toEqual({
      user: { id: claims.sub, email: "priya@media10.test", name: "Priya Shah" },
      createdAt: new Date(1_764_500_000 * 1000),
    });
  });

  it("gives no start time when the token doesn't say (which sessionAllowed refuses)", () => {
    expect(sessionStart(undefined)).toBeNull();
    expect(sessionStart(["password"])).toBeNull();
    expect(sessionStart([{ method: "password", timestamp: "soon" }])).toBeNull();
    expect(sessionFromClaims({ ...claims, amr: undefined })?.createdAt).toBeNull();
  });

  it("is no session without a person", () => {
    expect(sessionFromClaims(null)).toBeNull();
    expect(sessionFromClaims({ ...claims, sub: undefined })).toBeNull();
    expect(sessionFromClaims({ ...claims, email: 42 })).toBeNull();
    expect(sessionFromClaims({ ...claims, user_metadata: "x" })?.user.name).toBe("");
  });

  it("says plainly when a reset reuses the old password", () => {
    expect(classify({ code: "same_password", status: 422 })).toEqual({
      code: "weak_password",
      message: "Choose a password you haven't used here before. Ask for a new link to try again.",
    });
  });
});

describe("long jobs on Cloudflare go on the JOBS queue", () => {
  const afterFns: (() => Promise<void>)[] = [];
  const send = vi.fn(async () => undefined);
  const runJobsNow = vi.fn(async () => ({}));
  let onCf = true;
  let bindings: { JOBS?: { send: typeof send } } | null = { JOBS: { send } };

  beforeEach(() => {
    vi.resetModules();
    afterFns.length = 0;
    send.mockClear();
    runJobsNow.mockClear();
    onCf = true;
    bindings = { JOBS: { send } };
    vi.doMock("next/server", () => ({ after: (fn: () => Promise<void>) => afterFns.push(fn) }));
    vi.doMock("@/lib/platform", () => ({
      onCloudflare: () => onCf,
      cloudflareBindings: () => (onCf ? bindings : null),
    }));
    vi.doMock("@/lib/jobs/run", () => ({ runJobsNow }));
  });
  afterEach(() => {
    vi.doUnmock("next/server");
    vi.doUnmock("@/lib/platform");
    vi.doUnmock("@/lib/jobs/run");
  });

  async function kick(opts: { long?: boolean }) {
    const { kickJobs } = await import("@/lib/jobs/kick");
    await kickJobs(opts);
    for (const fn of afterFns) await fn();
  }

  it("sends one message for a long job, and still runs the quick ones", async () => {
    await kick({ long: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(runJobsNow).toHaveBeenCalledWith({ budgetMs: 22_000 });
  });

  it("doesn't use the queue for quick jobs", async () => {
    await kick({});
    expect(send).not.toHaveBeenCalled();
  });

  it("falls back to the sweep when the queue isn't bound", async () => {
    bindings = {};
    await kick({ long: true });
    expect(send).not.toHaveBeenCalled();
    expect(runJobsNow).toHaveBeenCalledWith({ budgetMs: 22_000 });
  });

  it("keeps Vercel as it was", async () => {
    onCf = false;
    await kick({ long: true });
    expect(send).not.toHaveBeenCalled();
    expect(runJobsNow).toHaveBeenCalledWith({ budgetMs: 55_000, long: true });
  });
});

describe("the internal frame-policy route", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock("@/lib/chat/frame-policy", () => ({
      frameAncestorsFor: async (slug: string) => `'self' https://${slug}.example`,
    }));
  });
  afterEach(() => vi.doUnmock("@/lib/chat/frame-policy"));

  async function call(slug: string, key: string | null) {
    const { GET } = await import("@/app/api/internal/frame-policy/[slug]/route");
    const headers = key ? { "x-billie-internal": key } : undefined;
    return GET(new Request(`https://billie.test/api/internal/frame-policy/${slug}`, { headers }), {
      params: Promise.resolve({ slug }),
    });
  }

  it("answers nobody without the internal key", async () => {
    expect((await call("ukcw", null)).status).toBe(404);
    expect((await call("ukcw", "0".repeat(32))).status).toBe(404);
  });

  it("gives the bot's frame-ancestors with it", async () => {
    const { internalMark } = await import("@/lib/chat/frame-mark");
    const res = await call("ukcw", internalMark());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ancestors: "'self' https://ukcw.example" });
  });

  it("only lets the app itself frame an address that isn't a bot's", async () => {
    const { internalMark } = await import("@/lib/chat/frame-mark");
    const res = await call("Not_A_Bot", internalMark());
    expect(await res.json()).toEqual({ ancestors: "'self'" });
  });
});
