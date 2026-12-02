import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { connection, connectionPlan, db, query, WORKER_POOL_MAX } from "@/lib/db/client";
import { FakeContext, inWorker } from "../helpers/cloudflare";
import { hasDb } from "../helpers/db";
import { WORKER_JOB_BATCH } from "@/lib/jobs/run";

const hyperdrive = (connectionString: string) => ({ HYPERDRIVE: { connectionString } });
const ctx = new FakeContext() as unknown as ExecutionContext;

describe("which database connection", () => {
  it("uses Hyperdrive on Workers, a pool per request", () => {
    const plan = connectionPlan(
      { env: hyperdrive("postgres://u:p@abc.hyperdrive.local:5432/db") as never, ctx },
      { DATABASE_URL: "postgres://u:p@elsewhere/db" },
    );
    expect(plan).toEqual({
      url: "postgres://u:p@abc.hyperdrive.local:5432/db",
      via: "hyperdrive",
      perRequest: true,
      max: WORKER_POOL_MAX,
    });
  });
  it("never shares a pool between Worker requests, even without Hyperdrive", () => {
    const plan = connectionPlan(
      { env: {} as never, ctx },
      { DATABASE_URL: "postgres://u:p@ep-x.eu-west-2.aws.neon.tech/db?sslmode=require" },
    );
    expect(plan?.perRequest).toBe(true);
    expect(plan?.via).toBe("url");
    expect(plan?.url).toContain("sslmode=verify-full");
  });
  it("uses DATABASE_URL with one pool for the process elsewhere", () => {
    expect(connectionPlan(null, { DATABASE_URL: "postgres://localhost/billie" })).toEqual({
      url: "postgres://localhost/billie",
      via: "url",
      perRequest: false,
      max: 10,
    });
    expect(connectionPlan(null, {})).toBeNull();
  });
  it("leaves room under a Worker's six open connections", () => {
    expect(WORKER_POOL_MAX).toBeLessThan(6);
  });
  it("runs fewer jobs at once on a Worker than the pool has connections", () => {
    expect(WORKER_JOB_BATCH).toBeLessThan(WORKER_POOL_MAX);
    expect(WORKER_JOB_BATCH).toBeGreaterThan(0);
  });
});

describe.skipIf(!hasDb)("connections in use", () => {
  const url = process.env.TEST_DATABASE_URL ?? "";
  const pools: { end(): Promise<void> }[] = [];
  afterAll(async () => {
    await Promise.all(pools.map((p) => p.end()));
  });

  it("gives each Worker request its own pool, reused within the request", async () => {
    const env = hyperdrive(url);
    const first = await inWorker(env, async () => {
      const a = connection();
      const b = connection();
      expect(a).toBe(b);
      expect(a.via).toBe("hyperdrive");
      const rows = await query<{ n: number }>(db, sql`SELECT 1 AS n`);
      expect(Number(rows[0].n)).toBe(1);
      return a;
    });
    const second = await inWorker(env, async () => connection());
    pools.push(first.pool, second.pool);
    expect(second).not.toBe(first);
  });

  it("runs transactions through the request's pool", async () => {
    await inWorker(hyperdrive(url), async () => {
      pools.push(connection().pool);
      const n = await db.transaction(async (tx) => {
        const rows = await query<{ n: number }>(tx, sql`SELECT 2 AS n`);
        return Number(rows[0].n);
      });
      expect(n).toBe(2);
    });
  });

  it("uses the process pool outside a Worker", () => {
    const a = connection();
    expect(a.via).toBe("url");
    expect(connection()).toBe(a);
  });
});
