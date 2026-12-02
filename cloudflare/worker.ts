/**
 * Billie's Worker on Cloudflare (docs/cloudflare.md): the Next.js app as built
 * by @opennextjs/cloudflare, plus the two schedules Vercel Cron ran before
 * (wrangler.jsonc "triggers"). Each schedule calls its own cron route, with
 * CRON_SECRET, through the app, so the work is the same code as on Vercel.
 */
// @ts-expect-error: made by `opennextjs-cloudflare build` before wrangler bundles this file.
import { default as handler } from "../.open-next/worker.js";

type Env = { CRON_SECRET?: string; NEXT_PUBLIC_APP_URL?: string };
type Handler = {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response>;
};
type ExecutionContext = { waitUntil(p: Promise<unknown>): void; passThroughOnException(): void };

/** Daily at 05:00 UTC; the other schedule is the sweep every 15 minutes. */
const DAILY = "0 5 * * *";

const app = handler as Handler;

/** The app's own address, for calling its routes from here (an internal one if unset). */
function base(env: Env): string {
  try {
    return new URL(env.NEXT_PUBLIC_APP_URL?.trim() ?? "").origin;
  } catch {
    return "https://billie.workers.internal";
  }
}

/** Calls one of the app's cron routes, with CRON_SECRET, inside this invocation. */
async function run(path: string, env: Env, ctx: ExecutionContext): Promise<void> {
  const res = await app.fetch(
    new Request(new URL(path, base(env)), {
      headers: { authorization: `Bearer ${env.CRON_SECRET ?? ""}` },
    }),
    env,
    ctx,
  );
  // A failed run shows as failed in Cloudflare's dashboard (Workers → billie-chat-bot → Logs).
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
}

const worker = {
  fetch: app.fetch,

  async scheduled(event: { cron: string }, env: Env, ctx: ExecutionContext): Promise<void> {
    await run(event.cron === DAILY ? "/api/cron/daily" : "/api/cron/jobs", env, ctx);
  },

  /**
   * The JOBS queue (lib/jobs/kick.ts): a long job was just queued. One run
   * works through everything due, long jobs included, so a batch of
   * messages needs only one. A queue invocation has 15 minutes.
   */
  async queue(_batch: unknown, env: Env, ctx: ExecutionContext): Promise<void> {
    await run("/api/cron/jobs?only=jobs", env, ctx);
  },
};

export default worker;
