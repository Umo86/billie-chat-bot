import "dotenv/config";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import * as schema from "@/lib/db/schema";
import { appUrl } from "@/lib/config";
import { INVITE_DAYS } from "@/lib/auth/config";
import { hashToken, newToken } from "@/lib/chat/token";
import { appDatabaseUrl, normaliseSsl } from "@/lib/db/urls";

/**
 * Run once, straight after the data is copied into the new (Supabase)
 * database and before anyone tries to sign in there:
 *
 *   DATABASE_URL=<the new Supabase connection string> pnpm tsx scripts/migrate-auth-to-supabase.ts
 *
 * Every existing account's authUserId points at a Neon Auth user that no
 * longer exists once sign-in moves to Supabase, so "Forgot password" would
 * have nothing to reset — there's no Supabase Auth account yet for anyone.
 * Instead this clears the stale link and makes each active person a fresh
 * sign-in link, the kind createInvitation() makes when an admin re-invites
 * someone already on the team: using it creates their Supabase Auth
 * account for the first time, with a password they choose, and re-links it
 * to their existing Billie account (same role, same bots).
 *
 * Doesn't send any email itself (so it has no dependency on email being
 * set up on the new server): it only prints the links. Send each one to
 * that person yourself. Safe to run more than once: anyone whose sign-in
 * already exists in Supabase (auth.users) is left alone, and so is anyone
 * with an open, unexpired link (re-invite them from Team for a fresh one).
 *
 * Uses its own direct connection (not lib/db/client, which is
 * "server-only" and meant for the running app), the same way
 * lib/db/migrate.ts does.
 */
async function main() {
  const url = appDatabaseUrl();
  if (!url) throw new Error("DATABASE_URL is not set.");
  const client = new Client({
    connectionString: normaliseSsl(url),
    connectionTimeoutMillis: 30_000,
  });
  await client.connect();
  const db = drizzle({ client, schema });
  try {
    // Only a Supabase database has auth.users; refuse anywhere else.
    const { rows: hasAuth } = await client.query<{ ok: boolean }>(
      "select to_regclass('auth.users') is not null as ok",
    );
    if (!hasAuth[0]?.ok)
      throw new Error("No auth.users table: DATABASE_URL isn't the new Supabase database.");

    const people = await db.query.users.findMany({ where: eq(schema.users.status, "active") });
    if (!people.length) {
      console.log("No active users to re-invite.");
      return;
    }
    // Sign-ins that already exist in Supabase: those people have moved over.
    const linked = people.map((p) => p.authUserId).filter((id): id is string => Boolean(id));
    const { rows: onSupabase } = linked.length
      ? await client.query<{ id: string }>(
          "select id::text as id from auth.users where id::text = any($1::text[])",
          [linked],
        )
      : { rows: [] };
    const moved = new Set(onSupabase.map((r) => r.id));

    let invited = 0;
    for (const person of people) {
      if (person.authUserId && moved.has(person.authUserId)) {
        console.log(`${person.email}: already signs in with Supabase, left alone.`);
        continue;
      }
      // Clearing the old link and making the new one happen together, or not at all.
      const link = await db.transaction(async (tx) => {
        await tx
          .update(schema.users)
          .set({ authUserId: null, linkedAt: null })
          .where(eq(schema.users.id, person.id));
        const open = await tx.query.invitations.findFirst({
          where: and(
            eq(schema.invitations.email, person.email),
            isNull(schema.invitations.acceptedAt),
            isNull(schema.invitations.revokedAt),
            gt(schema.invitations.expiresAt, sql`now()`),
          ),
        });
        if (open) return null;
        const token = newToken();
        await tx.insert(schema.invitations).values({
          email: person.email,
          fullName: person.fullName,
          role: person.role,
          tokenHash: hashToken(token),
          // Not person.id: acceptInvitation() requires invitedBy to be an
          // active admin when it's set, which a non-admin person re-inviting
          // themselves isn't. Left null, that check is skipped entirely —
          // exactly right for a system-generated re-bootstrap link.
          invitedBy: null,
          expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
        });
        return `${appUrl()}/invite/${token}`;
      });
      if (!link) {
        console.log(`${person.email}: already has an open link, left alone.`);
        continue;
      }
      invited++;
      console.log(`${person.email}  ${link}`);
    }
    console.log(`\n${invited} new link(s). Send each one to that person.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
