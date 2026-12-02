/**
 * Where Billie is running, for the safety rules that must never be relaxed
 * on the live site. Pure functions of the environment (tested in
 * tests/unit/env.test.ts); no imports, so next.config.ts and scripts can use
 * them too.
 *
 * - Deployed: on Cloudflare Workers, or BILLIE_ENV set to anything but
 *   "development" or "test". No local sign-in stand-in, no fixed fallback
 *   secrets, the set-up code always asked, files never on local disk.
 * - Production: deployed, unless BILLIE_ENV is "preview". No fake Claude or
 *   embeddings, and the rate-limit switch is ignored.
 *
 * wrangler.jsonc sets BILLIE_ENV=production on the Worker. Being on Workers
 * counts on its own, so a Worker whose BILLIE_ENV was removed or mistyped
 * still gets every production rule: the checks fail closed.
 */
type Env = Record<string, string | undefined>;

const LOCAL = new Set(["", "development", "test"]);

/** True inside the Workers runtime (wrangler dev and `pnpm preview` included). */
export function onWorkers(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

function billieEnv(env: Env): string {
  return (env.BILLIE_ENV ?? "").trim().toLowerCase();
}

export function isDeployed(env: Env = process.env, workers: boolean = onWorkers()): boolean {
  return workers || !LOCAL.has(billieEnv(env));
}

export function isProduction(env: Env = process.env, workers: boolean = onWorkers()): boolean {
  return isDeployed(env, workers) && billieEnv(env) !== "preview";
}
