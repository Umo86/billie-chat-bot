import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BAKED_ENV_FILES, bakedEnvFiles } from "../../scripts/predeploy";

describe("before a deploy", () => {
  it("refuses env files OpenNext would build into the Worker", () => {
    const here = new Set([".env", ".env.example", ".env.test"]);
    expect(bakedEnvFiles((n) => here.has(n))).toEqual([".env"]);
    expect(bakedEnvFiles(() => false)).toEqual([]);
    expect(BAKED_ENV_FILES).not.toContain(".env.example");
  });
  it("migrates first, and fails rather than skipping the migrations", () => {
    const deploy = (
      JSON.parse(readFileSync("package.json", "utf8")) as {
        scripts: Record<string, string>;
      }
    ).scripts.deploy;
    const steps = deploy.split("&&").map((s) => s.trim());
    expect(steps[0]).toBe("tsx scripts/predeploy.ts");
    expect(steps[1]).toBe("tsx lib/db/migrate.ts --required");
    expect(steps.at(-1)).toBe("opennextjs-cloudflare deploy");
  });
});
