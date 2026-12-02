import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, query, type DbOrTx } from "@/lib/db/client";
import { jobs } from "@/lib/db/schema";
import { safeError } from "@/lib/errors";

/**
 * Background jobs in Postgres: no extra service to run or pay for. A job is
 * claimed with FOR UPDATE SKIP LOCKED (so two workers never take the same
 * one) under a lease; a worker that dies leaves the lease to run out and the
 * job is retried. Failures back off exponentially; after max attempts the
 * job stays "failed" for a person to see. Work is kicked straight after the
 * request that queued it (lib/jobs/kick.ts: a message on the billie-jobs
 * queue on the Worker) and swept every 15 minutes by a Cron Trigger
 * (/api/cron/jobs).
 */
export type JobKind =
  | "ingest_source"
  | "knowledge_check"
  | "process_email"
  | "deliver_email_draft"
  | "notify_handover"
  | "notify_request"
  | "send_request_update"
  | "teams_direct"
  | "send_staff_reply"
  | "whatsapp_inbound"
  | "outlook_sync"
  | "refresh_web_sources"
  | "retention"
  | "weekly_summary"
  | "suggest_reply"
  | "nudge_waiting"
  | "weekly_bot_summary"
  | "outlook_sent_check"
  | "learn_from_sent"
  | "deadline_reminders"
  | "draft_reminders"
  | "send_reminders"
  | "show_days"
  | "show_day_post"
  | "budget_check"
  | "crawl_website"
  | "email_history"
  | "expire_waiting"
  | "slack_relay"
  | "slack_note"
  | "slack_event"
  | "slack_action"
  | "slack_direct"
  | "slack_email_digest"
  | "alert_email"
  | "crm_lead";

export type Job = typeof jobs.$inferSelect;

export const LEASE_MS = 5 * 60_000;

export function backoffMs(attempts: number): number {
  return Math.min(60 * 60_000, 30_000 * 2 ** Math.max(0, attempts - 1));
}

/**
 * Queues a job. With a dedupeKey it is queued once while one with the same
 * key is waiting or running; with `once` as well, never again while any job
 * with that key is kept (finished jobs are kept for 14 days): for messages
 * to people, which a retry of the job that queued them mustn't repeat.
 */
export async function enqueue(
  kind: JobKind,
  payload: Record<string, unknown>,
  opts: {
    runAt?: Date;
    dedupeKey?: string;
    once?: boolean;
    maxAttempts?: number;
    tx?: DbOrTx;
  } = {},
): Promise<string | null> {
  const runner = opts.tx ?? db;
  const key = opts.dedupeKey ?? null;
  const rows = await query<{ id: string }>(
    runner,
    sql`
    INSERT INTO jobs (kind, payload, run_at, dedupe_key, max_attempts)
    SELECT ${kind}::text, ${JSON.stringify(payload)}::jsonb,
           ${(opts.runAt ?? new Date()).toISOString()}::timestamptz,
           ${key}::text, ${opts.maxAttempts ?? 5}::int
    WHERE NOT ${Boolean(opts.once && key)}::boolean
       OR NOT EXISTS (SELECT 1 FROM jobs WHERE dedupe_key = ${key}::text)
    ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('queued', 'running')
    DO NOTHING
    RETURNING id`,
  );
  return rows[0]?.id ?? null;
}

/**
 * Jobs that can take minutes (one long Claude call): only run where there's
 * the time: the Worker's queue handler and cron sweeps (15 minutes), or
 * after a page that queues them off the Worker; never in the 30 seconds
 * left after a response.
 */
export const LONG_KINDS: JobKind[] = [
  "knowledge_check",
  "send_reminders",
  "crawl_website",
  "email_history",
];

/**
 * Takes up to `limit` due jobs: queued and due, or running with an expired
 * lease (the worker died) and tries left. A job whose lease ran out on its
 * last try is failed instead, so a job that keeps getting cut off can't run
 * for ever.
 */
export async function claim(
  limit: number,
  now = new Date(),
  opts: { skipKinds?: string[] } = {},
): Promise<Job[]> {
  const at = now.toISOString();
  await query(
    db,
    sql`
    UPDATE jobs
    SET status = 'failed', locked_until = NULL, finished_at = ${at}, updated_at = now(),
        last_error = 'It ran out of time on its last try.'
    WHERE status = 'running' AND locked_until < ${at} AND attempts >= max_attempts`,
  );
  const lease = new Date(now.getTime() + LEASE_MS).toISOString();
  const skip = opts.skipKinds?.length ? sql`AND kind NOT IN ${opts.skipKinds}` : sql``;
  const rows = await query<{ id: string }>(
    db,
    sql`
    UPDATE jobs SET status = 'running', attempts = attempts + 1, locked_until = ${lease}, updated_at = now()
    WHERE id IN (
      SELECT id FROM jobs
      WHERE ((status = 'queued' AND run_at <= ${at})
          OR (status = 'running' AND locked_until < ${at} AND attempts < max_attempts))
        ${skip}
      ORDER BY run_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`,
  );
  if (!rows.length) return [];
  const ids = rows.map((r) => String(r.id));
  return db.query.jobs.findMany({ where: (j, { inArray }) => inArray(j.id, ids) });
}

export async function complete(id: string): Promise<void> {
  await db
    .update(jobs)
    .set({ status: "done", lockedUntil: null, finishedAt: new Date(), lastError: null })
    .where(and(eq(jobs.id, id), eq(jobs.status, "running")));
}

/** A failure that retrying cannot fix (bad file, missing record): no more attempts. */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}

export async function fail(job: Job, err: unknown, now = new Date()): Promise<"retry" | "failed"> {
  const message = err instanceof PermanentJobError ? err.message : safeError(err, 1000);
  const permanent = err instanceof PermanentJobError;
  if (permanent || job.attempts >= job.maxAttempts) {
    await db
      .update(jobs)
      .set({ status: "failed", lockedUntil: null, lastError: message, finishedAt: now })
      .where(eq(jobs.id, job.id));
    return "failed";
  }
  await db
    .update(jobs)
    .set({
      status: "queued",
      lockedUntil: null,
      lastError: message,
      runAt: new Date(now.getTime() + backoffMs(job.attempts)),
    })
    .where(eq(jobs.id, job.id));
  return "retry";
}

export type Handlers = Partial<
  Record<JobKind, (payload: Record<string, unknown>, job: Job) => Promise<void>>
>;

/**
 * Runs due jobs until none are left or the time budget is used. `long` says
 * whether this function has time for the long kinds (LONG_KINDS).
 */
export async function runDueJobs(
  handlers: Handlers,
  opts: { budgetMs?: number; batch?: number; long?: boolean } = {},
): Promise<{ done: number; retried: number; failed: number }> {
  const deadline = Date.now() + (opts.budgetMs ?? 50_000);
  const result = { done: 0, retried: 0, failed: 0 };
  while (Date.now() < deadline) {
    const batch = await claim(opts.batch ?? 5, new Date(), {
      skipKinds: opts.long ? [] : LONG_KINDS,
    });
    if (!batch.length) break;
    await Promise.all(
      batch.map(async (job) => {
        const handler = handlers[job.kind as JobKind];
        try {
          // Not a permanent failure: during a deploy (or after a rollback) an older
          // version can claim a job a newer one queued. It's retried with backoff.
          if (!handler) throw new Error(`This version has no handler for ${job.kind}`);
          await handler(job.payload, job);
          await complete(job.id);
          result.done++;
        } catch (err) {
          console.error(`job ${job.kind} ${job.id} failed:`, safeError(err));
          const outcome = await fail(job, err);
          if (outcome === "retry") result.retried++;
          else result.failed++;
        }
      }),
    );
  }
  return result;
}

/** Old finished jobs are removed by the daily job after 14 days (failed ones after 60). */
export async function pruneJobs(now = new Date()): Promise<number> {
  const rows = await query(
    db,
    sql`
    DELETE FROM jobs
    WHERE (status = 'done' AND finished_at < ${new Date(now.getTime() - 14 * 86_400_000).toISOString()})
       OR (status = 'failed' AND finished_at < ${new Date(now.getTime() - 60 * 86_400_000).toISOString()})
    RETURNING id`,
  );
  return rows.length;
}
