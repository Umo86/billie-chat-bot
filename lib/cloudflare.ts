import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * The Worker's bindings and execution context for the request being served,
 * or null outside Cloudflare (`next dev`, `next start`, tests and scripts),
 * where Billie falls back to DATABASE_URL, a local folder for files and
 * Next.js after() for background work. Types come from `pnpm cf-typegen`
 * (cloudflare-env.d.ts).
 */
export type CloudflareRequest = { env: CloudflareEnv; ctx: ExecutionContext };

export function cloudflare(): CloudflareRequest | null {
  try {
    const { env, ctx } = getCloudflareContext();
    return env && ctx ? { env, ctx } : null;
  } catch {
    return null;
  }
}

/** The body of a message on the billie-jobs queue: only a nudge, never the work itself. */
export type JobKick = { kick: true; at: number };
