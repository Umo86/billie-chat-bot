/**
 * Writes .dev.vars for the end-to-end run on the local Workers build
 * (playwright.cloudflare.config.ts): the same stand-ins as the Next.js run.
 * Never real secrets: these are test-only values.
 */
import { writeFileSync } from "node:fs";

const port = process.argv[2] ?? "3100";
const db = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/billie_e2e";
const vars: Record<string, string> = {
  APP_ENV: "test",
  E2E_DATABASE_URL: db,
  DATABASE_URL: db,
  DIRECT_DATABASE_URL: db,
  NEXT_PUBLIC_APP_URL: `http://localhost:${port}`,
  BILLIE_LOCAL_AUTH: "1",
  NEON_AUTH_BASE_URL: "",
  AI_PROVIDER: "fake",
  EMBEDDINGS_PROVIDER: "fake",
  CRON_SECRET: "e2e-only-cron-secret-value",
  FIRST_ADMIN_EMAIL: "",
};
writeFileSync(
  ".dev.vars",
  Object.entries(vars)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join("\n") + "\n",
);
