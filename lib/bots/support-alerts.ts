import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { bots } from "@/lib/db/schema";
import { assertOnBot, peopleOnBot } from "@/lib/auth/bots";
import type { Actor } from "@/lib/authz";
import { writeAudit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { z } from "zod";

export async function saveSupportAlerts(
  actor: Actor,
  botId: string,
  raw: string,
  ownerId?: string | null,
) {
  await assertOnBot(actor, "inbox.reply", botId);
  const emails = [
    ...new Set(
      raw
        .toLowerCase()
        .split(/[,;\s]+/)
        .filter(Boolean),
    ),
  ];
  if (emails.length > 20 || emails.some((e) => e.length > 254 || !z.email().safeParse(e).success))
    throw new UserError("Enter up to 20 valid email addresses, separated by commas.");
  if (ownerId !== undefined && actor.role !== "admin")
    throw new UserError("Only admins can change the lead agent.");
  if (ownerId && !(await peopleOnBot(botId)).some((p) => p.id === ownerId))
    throw new UserError("Choose an active person on this bot.");
  await db.transaction(async (tx) => {
    const [bot] = await tx
      .select({ rules: bots.rules })
      .from(bots)
      .where(and(eq(bots.id, botId), isNull(bots.deletedAt)))
      .for("update");
    if (!bot) throw new UserError("Bot no longer available.");
    const supportAlerts = {
      ownerId: ownerId === undefined ? (bot.rules.supportAlerts?.ownerId ?? null) : ownerId,
      emails,
    };
    await tx
      .update(bots)
      .set({ rules: { ...bot.rules, supportAlerts } })
      .where(eq(bots.id, botId));
    await writeAudit(tx, {
      actorUserId: actor.id,
      entityType: "bot",
      entityId: botId,
      action: "update",
      summary: "Updated support alerts for this bot (" + emails.length + " extra recipients)",
      before: bot.rules.supportAlerts ?? {},
      after: supportAlerts,
    });
  });
}
