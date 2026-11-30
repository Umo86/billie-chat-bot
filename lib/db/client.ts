import type { SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { appDatabaseUrl, normaliseSsl } from "./urls";
import { cloudflareContext, onCloudflare } from "@/lib/platform";

/**
 * Server-only Postgres client.
 *
 * On Vercel (Node.js), following Neon's guidance for Fluid compute:
 * node-postgres over TCP with one connection pool, registered with
 * attachDatabasePool so idle connections close before the function is
 * suspended (it does nothing outside Vercel).
 *
 * On Cloudflare Workers, connections go through Hyperdrive (which keeps the
 * real pool to Postgres) and a Worker can't use a connection made during
 * another request, so each request gets its own small pool, kept for that
 * request only (docs/cloudflare.md).
 *
 * Either way the pool is made on first use, so importing this module during
 * `next build` without a database is harmless.
 */
type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;
type Instance = { db: DrizzleDb; pool: Pool };

let instance: Instance | null = null;
const perRequest = new WeakMap<object, Instance>();

function make(connectionString: string, cloudflare: boolean): Instance {
  const pool = new Pool({
    connectionString,
    max: cloudflare ? 4 : 10,
    idleTimeoutMillis: cloudflare ? 2_000 : 10_000,
    // A Neon compute that scaled to zero takes a moment to wake.
    connectionTimeoutMillis: 15_000,
  });
  // A dropped connection (compute restart, network) must not crash the process.
  pool.on("error", (err) => console.error("database pool error", err.message));
  return { db: drizzle({ client: pool, schema }), pool };
}

function connect(): Instance {
  if (onCloudflare()) {
    const { env, ctx } = cloudflareContext();
    let mine = perRequest.get(ctx);
    if (!mine) {
      const url = env.HYPERDRIVE?.connectionString ?? appDatabaseUrl();
      if (!url) throw new Error("The HYPERDRIVE binding (or DATABASE_URL) is not set");
      mine = make(url, true);
      perRequest.set(ctx, mine);
    }
    return mine;
  }
  if (instance) return instance;
  const url = appDatabaseUrl();
  if (!url) throw new Error("DATABASE_URL is not set");
  instance = make(normaliseSsl(url), false);
  void import("@vercel/functions")
    .then(({ attachDatabasePool }) => attachDatabasePool(instance!.pool))
    .catch(() => undefined);
  return instance;
}

export const db: DrizzleDb = new Proxy({} as DrizzleDb, {
  get(_target, prop) {
    const real = connect().db as unknown as Record<string | symbol, unknown>;
    const value = Reflect.get(real, prop);
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});

export type Db = DrizzleDb;
export type Tx = Parameters<Parameters<DrizzleDb["transaction"]>[0]>[0];
/** Either the pool or an open transaction: helpers that take one work inside or outside a transaction. */
export type DbOrTx = Db | Tx;

/** Rows of a raw SQL statement (node-postgres returns them under .rows). */
export async function query<T extends Record<string, unknown>>(
  runner: DbOrTx,
  statement: SQL,
): Promise<T[]> {
  const result = await runner.execute<T>(statement);
  return result.rows as T[];
}

/** Close the pool (scripts and tests). */
export async function closeDb(): Promise<void> {
  if (!instance) return;
  await instance.pool.end();
  instance = null;
}
