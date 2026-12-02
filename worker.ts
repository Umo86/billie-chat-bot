/**
 * The Worker's entry point. OpenNext builds the Next.js app into
 * .open-next/worker.js (fetch only); this adds Billie's other two ways in:
 *
 * - scheduled: the Cron Triggers in wrangler.jsonc (every 15 minutes, and
 *   once a day).
 * - queue: messages on billie-jobs, sent when a job is queued (lib/jobs/kick.ts).
 *
 * Both hand a Request object straight to the Next.js handler in this same
 * Worker, so the same code as the /api/cron routes runs with the same
 * bindings, logging and error handling. It's a function call, not an HTTP
 * request: nothing leaves the Worker and no public address is needed. The
 * request carries CRON_SECRET, which the routes check as before.
 */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- the file is made by the build
// @ts-ignore -- made by `opennextjs-cloudflare build`; not there before the first build.
import nextWorker from "./.open-next/worker.js";
import { cronRoute, internalRequest, queueOutcome } from "./lib/worker-routes";

type NextWorker = {
  fetch(request: Request, env: CloudflareEnv, ctx: ExecutionContext): Promise<Response>;
};
const next = nextWorker as NextWorker;

// Typed with the app's own Request and Response (the DOM ones), not ExportedHandler's.
const handler = {
  fetch(request: Request, env: CloudflareEnv, ctx: ExecutionContext) {
    return next.fetch(request, env, ctx);
  },

  async scheduled(controller: ScheduledController, env: CloudflareEnv, ctx: ExecutionContext) {
    const path = cronRoute(controller.cron);
    const response = await next.fetch(internalRequest(env, path), env, ctx);
    // A failed sweep shows as a failed cron run in the dashboard; the next one tries again.
    if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  },

  async queue(batch: MessageBatch, env: CloudflareEnv, ctx: ExecutionContext) {
    // One run of the job queue answers every kick in the batch: the work is in Postgres.
    const response = await next.fetch(internalRequest(env, "/api/cron/run"), env, ctx);
    if (queueOutcome(response.status) === "ack") batch.ackAll();
    else batch.retryAll({ delaySeconds: 60 });
  },
};

export default handler;
