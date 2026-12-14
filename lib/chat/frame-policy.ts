import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { bots } from "@/lib/db/schema";
import { frameAncestors } from "./domains";

/**
 * frame-ancestors for a bot's chat frame, read by proxy.ts: a live bot may be
 * shown by its allowed websites (and their subdomains); anything else only
 * inside the app itself (the Try page).
 */
export async function frameAncestorsFor(slug: string): Promise<string> {
  // Old addresses too: website code with a renamed bot's old address still works.
  const columns = { status: true, domains: true } as const;
  const bot =
    (await db.query.bots.findFirst({
      where: and(eq(bots.slug, slug), isNull(bots.deletedAt)),
      columns,
    })) ??
    (await db.query.bots.findFirst({
      where: and(sql`${slug} = ANY(${bots.previousSlugs})`, isNull(bots.deletedAt)),
      columns,
    }));
  return bot ? frameAncestors(bot.domains, bot.status === "live") : "'self'";
}
