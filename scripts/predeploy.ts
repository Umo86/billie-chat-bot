/**
 * Runs before every deploy (`pnpm run deploy`). OpenNext copies the values
 * in .env, .env.production, .env.local and .env.production.local into the
 * Worker it builds, so a local .env would ship its secrets (and test
 * settings such as AI_PROVIDER=fake) inside the code anyone with access to
 * the Cloudflare account can read. Deploy from a checkout without them, such
 * as GitHub Actions; the live values are Worker secrets (docs/cloudflare.md).
 */
import { existsSync } from "node:fs";
import path from "node:path";

/** The env files OpenNext would build into the Worker (its production list). */
export const BAKED_ENV_FILES = [".env", ".env.production", ".env.local", ".env.production.local"];

export function bakedEnvFiles(exists: (name: string) => boolean): string[] {
  return BAKED_ENV_FILES.filter((name) => exists(name));
}

function main() {
  const found = bakedEnvFiles((name) => existsSync(path.join(process.cwd(), name)));
  if (found.length) {
    console.error(
      `Not deploying: ${found.join(", ")} would be built into the Worker. ` +
        "Move it out of the project (or deploy from GitHub Actions), then try again.",
    );
    process.exit(1);
  }
  console.log("No local env files: safe to build for Cloudflare.");
}

if (process.argv[1]?.endsWith("predeploy.ts")) main();
