import { cronAuthorised } from "@/lib/cron";

/**
 * Works through queued jobs. Called inside the Worker when a message arrives
 * on the billie-jobs queue (worker.ts), which a request sends as soon as it
 * queues work (lib/jobs/kick.ts). A queue consumer has 15 minutes, so the
 * long jobs (the knowledge check, reading a whole website) run here too.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return new Response("Unauthorised", { status: 401 });
  const { runJobsNow } = await import("@/lib/jobs/run");
  const result = await runJobsNow({ budgetMs: 240_000, long: true });
  return Response.json({ ok: true, ...result });
}
