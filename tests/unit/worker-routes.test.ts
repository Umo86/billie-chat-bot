import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CRONS, cronRoute, internalRequest, queueOutcome } from "@/lib/worker-routes";

/** wrangler.jsonc is JSON with comments and trailing commas. */
function wrangler(): Record<string, unknown> {
  const text = readFileSync("wrangler.jsonc", "utf8")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(text) as Record<string, unknown>;
}

describe("Cron Triggers", () => {
  const crons = (wrangler().triggers as { crons: string[] }).crons;

  it("doesn't sweep every minute, so the database can sleep", () => {
    expect(crons).toContain("*/15 * * * *");
    expect(crons).not.toContain("* * * * *");
    expect(cronRoute("*/15 * * * *")).toBe("/api/cron/jobs");
  });
  it("still runs the daily work", () => {
    expect(crons).toContain("0 5 * * *");
    expect(cronRoute("0 5 * * *")).toBe("/api/cron/daily");
  });
  it("has a route for every schedule in wrangler.jsonc", () => {
    for (const c of crons) expect(Object.keys(CRONS)).toContain(c);
  });
  it("sends an unknown schedule to the safe sweep", () => {
    expect(cronRoute("30 2 * * *")).toBe("/api/cron/jobs");
  });
});

describe("requests made inside the Worker", () => {
  it("carry CRON_SECRET like Vercel Cron's did", () => {
    const r = internalRequest(
      { CRON_SECRET: " s3cret ", NEXT_PUBLIC_APP_URL: "https://billie.example.dev" },
      "/api/cron/run",
    );
    expect(r.url).toBe("https://billie.example.dev/api/cron/run");
    expect(r.method).toBe("GET");
    expect(r.headers.get("authorization")).toBe("Bearer s3cret");
  });
  it("still form a request without an app address", () => {
    expect(internalRequest({}, "/api/cron/jobs").url).toBe("https://billie.internal/api/cron/jobs");
  });
});

describe("queue messages", () => {
  it("are done when the run worked, or can never work", () => {
    expect(queueOutcome(200)).toBe("ack");
    expect(queueOutcome(401)).toBe("ack");
  });
  it("are tried again when the run failed", () => {
    expect(queueOutcome(500)).toBe("retry");
    expect(queueOutcome(503)).toBe("retry");
  });
});

describe("wrangler.jsonc", () => {
  const w = wrangler() as {
    name: string;
    main: string;
    vars: Record<string, string>;
    hyperdrive: { binding: string; id: string }[];
    r2_buckets: { binding: string; bucket_name: string; jurisdiction?: string }[];
    queues: { producers: { binding: string; queue: string }[]; consumers: { queue: string }[] };
  };
  it("turns on the production rules", () => {
    expect(w.vars.BILLIE_ENV).toBe("production");
  });
  it("keeps files in the EU bucket", () => {
    expect(w.r2_buckets).toContainEqual({
      binding: "FILES",
      bucket_name: "billie-files",
      jurisdiction: "eu",
    });
  });
  it("produces and consumes the job queue in the same Worker", () => {
    expect(w.queues.producers).toContainEqual({ binding: "JOBS", queue: "billie-jobs" });
    expect(w.queues.consumers.map((c) => c.queue)).toContain("billie-jobs");
    expect(w.main).toBe("worker.ts");
  });
  it("reaches the database through Hyperdrive", () => {
    expect(w.hyperdrive[0]?.binding).toBe("HYPERDRIVE");
  });
  it("holds no secrets", () => {
    const text = readFileSync("wrangler.jsonc", "utf8");
    for (const name of [
      "CRON_SECRET",
      "ANTHROPIC_API_KEY",
      "NEON_AUTH_COOKIE_SECRET",
      "DATABASE_URL",
    ])
      expect(Object.keys(w.vars)).not.toContain(name);
    expect(text).not.toMatch(/postgres(ql)?:\/\//);
  });
});
