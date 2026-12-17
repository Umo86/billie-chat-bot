import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { privateDatabase, usesPrivateDatabase } from "./private";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { Client } from "pg";
import { describeDatabase, migrationDatabaseUrl, normaliseSsl } from "./urls";

/**
 * Local and preview databases only. The production build checks existing
 * migrations in the private schema. For other environments, apply any
 * migrations the database hasn't had, over the direct (unpooled)
 * connection, recording each in drizzle.__drizzle_migrations. Safe to run on
 * every deploy; prints the host, never the credentials.
 */
export async function runMigrations(url: string, folder = "lib/db/migrations"): Promise<void> {
  const client = new Client({
    connectionString: normaliseSsl(url),
    connectionTimeoutMillis: 30_000,
  });
  await client.connect();
  try {
    await migrate(drizzle({ client }), { migrationsFolder: folder });
  } finally {
    await client.end();
  }
}

async function main() {
  if (usesPrivateDatabase()) {
    // The runtime account has no DDL privileges. Supabase schema changes are
    // applied separately, then checked here before a build is released.
    const c = new Client(privateDatabase());
    await c.connect();
    try {
      const expected = readMigrationFiles({ migrationsFolder: "lib/db/migrations" });
      const { rows } = await c.query(
        "SELECT hash, created_at, current_database() AS db_name, current_schema() AS location FROM billie_drizzle.__drizzle_migrations ORDER BY id",
      );
      if (
        !expected.length ||
        rows.length !== expected.length ||
        expected.some(
          (m, i) =>
            rows[i].db_name !== "postgres" ||
            rows[i].location !== "billie" ||
            rows[i].hash !== m.hash ||
            Number(rows[i].created_at) !== m.folderMillis,
        )
      )
        throw new Error("Supabase migration history mismatch");
      const identity = await c.query(
        "SELECT current_user AS role, backend FROM billie_drizzle.backend_identity",
      );
      if (
        identity.rows[0]?.role !== "billiedb_app" ||
        identity.rows[0]?.backend !== "billiedb.umitbozdag.co.uk"
      )
        throw new Error("Wrong database instance");
      await c.query("SELECT id FROM bots LIMIT 1");
      console.log("Verified Billie Supabase schema and migration history.");
    } finally {
      await c.end();
    }
    return;
  }
  const url = migrationDatabaseUrl();
  if (!url) {
    // A preview build without a database still builds; it just has nothing to migrate.
    console.warn("No database URL set: skipping migrations.");
    return;
  }
  console.log(`Migrating ${describeDatabase(url)}`);
  await runMigrations(url);
  console.log("Migrations up to date.");
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
