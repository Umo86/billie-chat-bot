import { cronAuthorised } from "@/lib/cron";

/**
 * Every 15 minutes (vercel.json, or wrangler.jsonc on Cloudflare): checks the event mailboxes and works through
 * queued jobs (reading files, drafting emails, alerts, WhatsApp). Most jobs
 * already ran straight after the request that queued them; this is the
 * safety net that retries failures and picks up anything left over. Not
 * every minute: the database then sleeps when nobody is using Billie, which
 * keeps it inside Neon's monthly compute allowance.
 */
export const dynamic = "force-dynamic";
// Five minutes: a long job (the knowledge check) claimed near the end of the sweep still finishes.
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAuthorised(request)) return new Response("Unauthorised", { status: 401 });
  // ?only=jobs: Cloudflare's JOBS queue, straight after a long job was queued
  // (cloudflare/worker.ts). Just the queue, with the queue invocation's time.
  if (new URL(request.url).searchParams.get("only") === "jobs") {
    const [{ runJobsNow }, { onCloudflare }] = await Promise.all([
      import("@/lib/jobs/run"),
      import("@/lib/platform"),
    ]);
    const result = await runJobsNow({ budgetMs: onCloudflare() ? 600_000 : 250_000, long: true });
    return Response.json({ ok: true, ...result });
  }
  const { minuteTick } = await import("@/lib/jobs/run");
  const result = await minuteTick();
  return Response.json({ ok: true, ...result });
}
