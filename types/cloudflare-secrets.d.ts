/**
 * Secrets the Worker reads straight from its env (worker.ts). They're added
 * with `wrangler secret put`, never in wrangler.jsonc, so `wrangler types`
 * can't see them. The full list is in docs/cloudflare.md.
 */
interface CloudflareEnv {
  CRON_SECRET?: string;
}
