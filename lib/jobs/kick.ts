import "server-only";
import { onCloudflare } from "@/lib/platform";

/**
 * Start working on queued jobs straight after the current response is sent
 * (Next.js after()), so a file is read in seconds rather than at the next
 * cron sweep. Outside a request (scripts, tests) it does nothing: the cron
 * sweep or the test itself runs the queue. `long` only from pages whose
 * functions have five minutes (maxDuration 300), for the long kinds.
 */
export async function kickJobs(opts: { long?: boolean } = {}): Promise<void> {
  try {
    const { after } = await import("next/server");
    after(async () => {
      const { runJobsNow } = await import("./run");
      // On Cloudflare, work after a response stops 30 seconds later: long jobs wait for the
      // cron sweep there, which has 15 minutes (docs/cloudflare.md).
      await runJobsNow(
        onCloudflare() ? { budgetMs: 22_000 } : { budgetMs: 55_000, long: opts.long },
      );
    });
  } catch {
    // Not inside a request: nothing to schedule.
  }
}

let lastSweep = 0;
const SWEEP_EVERY_MS = 60_000;

/**
 * While the team is using Billie, pick up retries and anything left over
 * (at most once a minute per server instance). Cheap when nothing is due:
 * one indexed query. The 15-minute Vercel Cron sweep covers
 * the hours when nobody is signed in.
 */
export async function sweepWhileBusy(now = Date.now()): Promise<void> {
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  try {
    const { after } = await import("next/server");
    after(async () => {
      const { runJobsNow } = await import("./run");
      await runJobsNow({ budgetMs: onCloudflare() ? 20_000 : 25_000 });
    });
  } catch {
    // Not inside a request.
  }
}
