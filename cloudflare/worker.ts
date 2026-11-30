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

/** Daily at 05:00 UTC; everything else is the every-minute sweep. */
const DAILY = "0 5 * * *";

const app = handler as Handler;

const worker = {
  fetch: app.fetch,

  async scheduled(event: { cron: string }, env: Env, ctx: ExecutionContext): Promise<void> {
    const path = event.cron === DAILY ? "/api/cron/daily" : "/api/cron/jobs";
    const base = env.NEXT_PUBLIC_APP_URL?.trim() || "https://billie.workers.internal";
    const res = await app.fetch(
      new Request(new URL(path, base), {
        headers: { authorization: `Bearer ${env.CRON_SECRET ?? ""}` },
      }),
      env,
      ctx,
    );
    // A failed run shows as failed in Cloudflare's dashboard (Workers → billie → Logs).
    if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  },
};

export default worker;
