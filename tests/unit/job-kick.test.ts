import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeQueue, inWorker } from "../helpers/cloudflare";

/**
 * How queued work gets started. after() is a stand-in that keeps the
 * callbacks (as Next.js does until the response is sent); the job runner is
 * a stand-in that records how it was asked to run.
 */
const later: (() => unknown)[] = [];
vi.mock("next/server", () => ({ after: (fn: () => unknown) => later.push(fn) }));
const runs: { budgetMs?: number; long?: boolean }[] = [];
vi.mock("@/lib/jobs/run", () => ({
  runJobsNow: async (opts: { budgetMs?: number; long?: boolean }) => {
    runs.push(opts);
    return { done: 0, retried: 0, failed: 0 };
  },
}));

const { kickJobs, sendKick, sweepWhileBusy } = await import("@/lib/jobs/kick");

async function afterResponse() {
  for (const fn of later.splice(0)) await fn();
}

beforeEach(() => {
  later.length = 0;
  runs.length = 0;
});

describe("starting queued work on the Worker", () => {
  it("sends a nudge on billie-jobs once the response is sent, and runs nothing itself", async () => {
    const JOBS = fakeQueue();
    await inWorker({ JOBS }, async () => {
      await kickJobs({ long: true });
      expect(JOBS.sent).toHaveLength(0);
      await afterResponse();
    });
    expect(JOBS.sent).toEqual([{ kick: true, at: expect.any(Number) }]);
    expect(runs).toHaveLength(0);
  });

  it("runs the short jobs itself if the queue refuses the nudge", async () => {
    const broken = {
      send: async () => {
        throw new Error("Queue is unavailable");
      },
    };
    await sendKick(broken as unknown as Queue);
    expect(runs).toEqual([{ budgetMs: 20_000 }]);
  });

  it("sweeps through the queue too while people are using Billie", async () => {
    const JOBS = fakeQueue();
    await inWorker({ JOBS }, async () => {
      await sweepWhileBusy(Date.now() + 10 * 60_000);
      await afterResponse();
    });
    expect(JOBS.sent).toHaveLength(1);
    expect(runs).toHaveLength(0);
  });
});

describe("starting queued work elsewhere (next dev, next start)", () => {
  it("runs the queue after the response, long jobs only when asked", async () => {
    await kickJobs({ long: true });
    await kickJobs();
    await afterResponse();
    expect(runs).toEqual([
      { budgetMs: 55_000, long: true },
      { budgetMs: 55_000, long: undefined },
    ]);
  });
});

describe("the route the queue handler calls", () => {
  it("needs CRON_SECRET, then runs every kind of job", async () => {
    const saved = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-only-cron-secret";
    try {
      const { GET } = await import("@/app/api/cron/run/route");
      const refused = await GET(new Request("https://billie.test/api/cron/run"));
      expect(refused.status).toBe(401);
      expect(runs).toHaveLength(0);
      const ok = await GET(
        new Request("https://billie.test/api/cron/run", {
          headers: { authorization: "Bearer test-only-cron-secret" },
        }),
      );
      expect(ok.status).toBe(200);
      expect(runs).toEqual([{ budgetMs: 240_000, long: true }]);
    } finally {
      if (saved === undefined) Reflect.deleteProperty(process.env, "CRON_SECRET");
      else process.env.CRON_SECRET = saved;
    }
  });
});
