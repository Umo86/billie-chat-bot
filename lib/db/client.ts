import type { SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { cloudflare, type CloudflareRequest } from "@/lib/cloudflare";
import * as schema from "./schema";
import { appDatabaseUrl, normaliseSsl } from "./urls";

/**
 * Server-only Postgres client: node-postgres and Drizzle, in two shapes.
 *
 * - On Cloudflare Workers, through Hyperdrive (the HYPERDRIVE binding), with
 *   a small pool made for each request and never shared. Workers can't use
 *   a socket opened by another request, and Hyperdrive already keeps the
 *   real connections to Neon warm, so a pool per request is Cloudflare's
 *   guidance and costs next to nothing. It's kept for the request by its
 *   ExecutionContext, so the proxy, the page and the work after the response
 *   share it.
 * - Everywhere else (`next dev`, `next start`, tests, scripts), one pool for
 *   the process from DATABASE_URL, made on first use, so importing this
 *   module during `next build` without a database is harmless.
 */
type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;
type Connection = { db: DrizzleDb; pool: Pool; via: "hyperdrive" | "url" };

/**
 * At most 4 connections per Worker request: a Worker has 6 open connections
 * at once (Claude and other fetches count too), and the job runner takes
 * fewer jobs at a time than this (lib/jobs/run.ts), so a job holding a
 * transaction always leaves a connection free.
 */
export const WORKER_POOL_MAX = 4;

export type ConnectionPlan = {
  url: string;
  via: "hyperdrive" | "url";
  perRequest: boolean;
  max: number;
};

/** Which database to use and how, for this request (or this process). Pure: tested. */
export function connectionPlan(
  cf: CloudflareRequest | null,
  env: Record<string, string | undefined> = process.env,
): ConnectionPlan | null {
  if (cf) {
    const hyperdrive = cf.env.HYPERDRIVE?.connectionString;
    if (hyperdrive)
      return { url: hyperdrive, via: "hyperdrive", perRequest: true, max: WORKER_POOL_MAX };
    // A Worker without the binding still never shares sockets between requests.
    const url = appDatabaseUrl(env);
    return url
      ? { url: normaliseSsl(url), via: "url", perRequest: true, max: WORKER_POOL_MAX }
      : null;
  }
  const url = appDatabaseUrl(env);
  return url ? { url: normaliseSsl(url), via: "url", perRequest: false, max: 10 } : null;
}

function open(plan: ConnectionPlan): Connection {
  const pool = new Pool({
    connectionString: plan.url,
    max: plan.max,
    // On Workers, close idle sockets quickly so they don't hold one of the six.
    idleTimeoutMillis: plan.perRequest ? 1_000 : 10_000,
    // A Neon compute that scaled to zero takes a moment to wake.
    connectionTimeoutMillis: 15_000,
  });
  // A dropped connection (compute restart, network) must not crash the process.
  pool.on("error", (err) => console.error("database pool error", err.message));
  return { db: drizzle({ client: pool, schema }), pool, via: plan.via };
}

let shared: Connection | null = null;
const perRequest = new WeakMap<object, Connection>();

/** The connection for the current request (Workers) or process (everywhere else). */
export function connection(): Connection {
  const cf = cloudflare();
  if (cf) {
    const existing = perRequest.get(cf.ctx);
    if (existing) return existing;
  } else if (shared) {
    return shared;
  }
  const plan = connectionPlan(cf);
  if (!plan) throw new Error("DATABASE_URL is not set");
  const made = open(plan);
  if (cf) perRequest.set(cf.ctx, made);
  else shared = made;
  return made;
}

export const db: DrizzleDb = new Proxy({} as DrizzleDb, {
  get(_target, prop) {
    const real = connection().db as unknown as Record<string | symbol, unknown>;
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

/** Close the process's pool (scripts and tests). */
export async function closeDb(): Promise<void> {
  if (!shared) return;
  await shared.pool.end();
  shared = null;
}
