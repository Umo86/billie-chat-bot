import base from "./playwright.config";

/**
 * The same end-to-end tests against the Cloudflare Workers build, run
 * locally in Cloudflare's own runtime (workerd, via wrangler dev): Postgres
 * through the local Hyperdrive stand-in (wrangler.jsonc localConnectionString,
 * the e2e database) and an R2 bucket kept on disk. Build first with
 * `pnpm cf:build`. Settings come from .dev.vars (written by tests/e2e/cf-vars.ts).
 */
const PORT = 3100;

const config = {
  ...base,
  webServer: {
    ...base.webServer,
    command: `pnpm exec tsx tests/e2e/reset-db.ts && pnpm exec tsx tests/e2e/cf-vars.ts ${PORT} && pnpm exec wrangler dev --port ${PORT} --ip 127.0.0.1 --persist-to .wrangler/e2e-state`,
    timeout: 180_000,
  },
};

export default config;
