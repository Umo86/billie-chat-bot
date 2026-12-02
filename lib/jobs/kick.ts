import "server-only";
import { cloudflare, type JobKick } from "@/lib/cloudflare";

/**
 * Starts work on queued jobs straight after the current response is sent
 * (Next.js after(), which is ctx.waitUntil on the Worker), so a file is read
 * in seconds rather than at the next cron sweep. The jobs themselves are in
 * Postgres (lib/jobs/queue.ts), which stays the source of truth.
 *
 * - On the Worker: a small message on the billie-jobs queue (the JOBS
 *   binding), and the same Worker's queue handler runs the job queue
 *   (worker.ts → /api/cron/run). A queue consumer has 15 minutes, where work
 *   after a response has only 30 seconds, so every kind of job, long ones
 *   included, runs there. Sent after the response, so the transaction that
 *   queued the job has committed by the time anyone looks for it.
 * - Elsewhere (`next dev`, `next start`): the queue runs in after() itself;
 *   `long` only from pages that queue the long kinds.
 * - Outside a request (scripts, tests) it does nothing: the cron sweep or
 *   the test itself runs the queue.
 */
export async function kickJobs(opts: { long?: boolean } = {}): Promise<void> {
  try {
    const { after } = await import("next/server");
    const queue = cloudflare()?.env.JOBS;
    if (queue) {
      after(() => sendKick(queue));
      return;
    }
    after(async () => {
      const { runJobsNow } = await import("./run");
      await runJobsNow({ budgetMs: 55_000, long: opts.long });
    });
  } catch {
    // Not inside a request: nothing to schedule.
  }
}

/** The nudge on the Worker. If the queue refuses it, the short jobs run here instead. */
export async function sendKick(queue: Queue, now = Date.now()): Promise<void> {
  const body: JobKick = { kick: true, at: now };
  try {
    await queue.send(body);
  } catch (err) {
    console.error("job queue unavailable", err instanceof Error ? err.message : err);
    const { runJobsNow } = await import("./run");
    // About 30 seconds after a response: the long kinds wait for the sweep.
    await runJobsNow({ budgetMs: 20_000 });
  }
}

let lastSweep = 0;
const SWEEP_EVERY_MS = 60_000;

/**
 * While the team is using Billie, pick up retries and anything left over
 * (at most once a minute per server instance). Cheap when nothing is due:
 * one indexed query. The 15-minute cron sweep covers the hours when nobody
 * is signed in.
 */
export async function sweepWhileBusy(now = Date.now()): Promise<void> {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  try {
    const { after } = await import("next/server");
    const queue = cloudflare()?.env.JOBS;
    if (queue) {
      after(() => sendKick(queue, now));
      return;
    }
    after(async () => {
      const { runJobsNow } = await import("./run");
      await runJobsNow({ budgetMs: 25_000 });
    });
  } catch {
    // Not inside a request.
  }
}
