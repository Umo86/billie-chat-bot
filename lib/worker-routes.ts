/**
 * How worker.ts turns a Cron Trigger or a queue message into a call to the
 * Next.js handler. Pure functions (tested in tests/unit/worker-routes.test.ts);
 * no imports, so the Worker entry stays small.
 */

/** The cron expressions in wrangler.jsonc, and the route each one runs. */
export const CRONS = {
  "*/15 * * * *": "/api/cron/jobs",
  "0 5 * * *": "/api/cron/daily",
} as const;

export function cronRoute(cron: string): string {
  const route = (CRONS as Record<string, string>)[cron];
  // An unknown schedule (one added in the dashboard) still gets the safe sweep.
  return route ?? "/api/cron/jobs";
}

/**
 * A request for one of the cron routes, made inside the Worker. It carries
 * CRON_SECRET like Vercel Cron's did; without the secret the route refuses it.
 */
export function internalRequest(
  env: { CRON_SECRET?: string; NEXT_PUBLIC_APP_URL?: string },
  path: string,
): Request {
  const base = env.NEXT_PUBLIC_APP_URL?.trim() || "https://billie.internal";
  return new Request(new URL(path, base), {
    method: "GET",
    headers: { authorization: `Bearer ${env.CRON_SECRET?.trim() ?? ""}` },
  });
}

/**
 * Whether a queue message has done its job. A 401 (CRON_SECRET missing) can't
 * be fixed by trying again, so those are acknowledged too; the cron sweep
 * says the same thing louder.
 */
export function queueOutcome(status: number): "ack" | "retry" {
  if (status >= 200 && status < 300) return "ack";
  if (status === 401) return "ack";
  return "retry";
}
