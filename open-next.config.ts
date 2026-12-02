import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

/**
 * OpenNext for Cloudflare. Billie's pages are rendered for each request and
 * nothing uses ISR or "use cache", so the only cached pages are the ones
 * prerendered at build time: they're served from the Worker's static assets
 * (no extra bucket, nothing to revalidate).
 */
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
