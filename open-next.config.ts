import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

/**
 * The Workers build (docs/cloudflare.md). Billie's pages are all dynamic and
 * it uses no Next.js data cache, so pages prerendered at build are served
 * from the static assets and nothing else needs a cache store.
 */
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
});
