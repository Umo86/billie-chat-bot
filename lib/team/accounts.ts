import "server-only";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db, type Tx } from "@/lib/db/client";
import { botMembers, bots, invitations, users } from "@/lib/db/schema";
import { addToBot } from "@/lib/bots/people";
import { writeAudit } from "@/lib/audit";
import { hashToken, newToken } from "@/lib/chat/token";
import { appUrl, emailConfigured } from "@/lib/config";
import { sendEmail } from "@/lib/email/send";
import { EMAIL_PATTERN, INVITE_DAYS, firstAdminAllowed, normaliseEmail } from "@/lib/auth/config";
import type { AuthUser } from "@/lib/auth/provider";
import type { Actor, Role } from "@/lib/authz";

/**
 * The team: the first admin, invitations, roles and suspensions. Passwords
 * are never here: Neon Auth keeps them. A Billie account is linked to a
 * Neon Auth user only by the first-run set-up or by an invitation link, so
 * signing up with Neon Auth alone never gets anyone into Billie.
 */
export class AccountError extends Error {}

export async function hasAnyUser(): Promise<boolean> {
  const row = await db.query.users.findFirst({ columns: { id: true } });
  return Boolean(row);
}

export function checkFirstAdmin(input: { name: string; email: string }): void {
  if (!input.name.trim()) throw new AccountError("Add your name.");
  if (!EMAIL_PATTERN.test(normaliseEmail(input.email)))
    throw new AccountError("That email doesn't look right.");
  if (!firstAdminAllowed(input.email))
    throw new AccountError(
      "Only the address set as FIRST_ADMIN_EMAIL can create the first account.",
    );
}

/** First run only: links the first signed-up person as an admin. Serialised so two can't race. */
export async function linkFirstAdmin(
  authUser: AuthUser,
  name: string,
  startedAt: Date,
): Promise<string> {
  checkFirstAdmin({ name, email: authUser.email });
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(424242)`);
    const any = await tx.query.users.findFirst({ columns: { id: true } });
    if (any) throw new AccountError("Billie is already set up. Sign in instead.");
    const [u] = await tx
      .insert(users)
      .values({
        authUserId: authUser.id,
        linkedAt: startedAt,
        email: normaliseEmail(authUser.email),
        fullName: name.trim(),
        role: "admin",
      })
      .returning();
    await writeAudit(tx, {
      actorUserId: u.id,
      entityType: "user",
      entityId: u.id,
      action: "create",
      summary: "Created the first admin account",
    });
    return u.id;
  });
}

export function inviteLink(token: string): string {
  return `${appUrl()}/invite/${token}`;
}

/** An invitation, or for someone already on the team, a fresh link to sign in with. */
export async function createInvitation(
  actor: Actor,
  input: { email: string; name: string; role: Role; botIds?: string[] },
): Promise<{ link: string; emailed: boolean }> {
  const email = normaliseEmail(input.email);
  if (!EMAIL_PATTERN.test(email)) throw new AccountError("That email doesn't look right.");
  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  // The bots they'll work on once they join (only bots that exist).
  const wanted = [...new Set(input.botIds ?? [])];
  const botIds = wanted.length
    ? (
        await db
          .select({ id: bots.id })
          .from(bots)
          .where(and(inArray(bots.id, wanted), isNull(bots.deletedAt)))
      ).map((b) => b.id)
    : [];
  const name = input.name.trim() || existing?.fullName || email.split("@")[0];
  const token = newToken();
  await db.transaction(async (tx) => {
    // Older open links for the same address stop working.
    await tx
      .update(invitations)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(invitations.email, email),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
        ),
      );
    await tx.insert(invitations).values({
      email,
      fullName: name,
      role: existing?.role ?? input.role,
      botIds,
      tokenHash: hashToken(token),
      invitedBy: actor.id,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
    });
    await writeAudit(tx, {
      actorUserId: actor.id,
      entityType: "invitation",
      action: "invite",
      summary: existing
        ? `Made a new sign-in link for ${name}`
        : `Invited ${name} as ${input.role}`,
    });
  });
  const link = inviteLink(token);
  let emailed = false;
  if (emailConfigured()) {
    try {
      await sendEmail({
        to: email,
        subject: existing
          ? "Your link to sign in to Billie"
          : `${actor.name} invited you to Billie`,
        text: `Hi ${name.split(" ")[0]},\n\n${
          existing
            ? "Use this link to sign in to Billie again:"
            : `${actor.name} invited you to Billie, the Media10 chat and email assistant. Use this link to choose your password and sign in:`
        }\n\n${link}\n\nThe link works once and expires in ${INVITE_DAYS} days.`,
      });
      emailed = true;
    } catch (err) {
      console.warn("invite email not sent", err instanceof Error ? err.message : err);
    }
  }
  return { link, emailed };
}

export async function invitationForToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  const row = await db.query.invitations.findFirst({
    where: and(
      eq(invitations.tokenHash, hashToken(token)),
      isNull(invitations.acceptedAt),
      isNull(invitations.revokedAt),
      gt(invitations.expiresAt, new Date()),
    ),
  });
  return row ?? null;
}

/**
 * From a bot's People step: puts someone on this bot as an agent. Someone
 * already an agent is just added (no link). A new person gets an invitation
 * as an agent, on this bot only. Anyone else already on the team is refused
 * here: a new link for an existing account signs in as that account, so only
 * a super admin (Settings → Team) may make one.
 */
export async function inviteToBot(
  actor: Actor,
  botId: string,
  input: { email: string; name: string },
): Promise<{ added: true } | { link: string; emailed: boolean }> {
  const email = normaliseEmail(input.email);
  if (!EMAIL_PATTERN.test(email)) throw new AccountError("That email doesn't look right.");
  const bot = await db.query.bots.findFirst({
    where: and(eq(bots.id, botId), isNull(bots.deletedAt)),
  });
  if (!bot) throw new AccountError("That bot no longer exists.");
  const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (existing) {
    if (existing.role === "admin")
      throw new AccountError("They're a super admin, so they already work on every bot.");
    if (existing.role !== "agent")
      throw new AccountError(
        "They're an event manager. Ask a super admin to put them on this bot.",
      );
    if (existing.status !== "active")
      throw new AccountError("Their account is suspended. Ask a super admin to reactivate it.");
    await db.transaction(async (tx) => {
      await addToBot(tx, botId, existing.id, actor.id);
      await writeAudit(tx, {
        actorUserId: actor.id,
        entityType: "bot",
        entityId: botId,
        action: "update",
        summary: `Put ${existing.fullName || existing.email} on "${bot.name}" as an agent`,
      });
    });
    return { added: true };
  }
  return createInvitation(actor, { email, name: input.name, role: "agent", botIds: [botId] });
}

/**
 * Uses the link up and links the signed-in Neon Auth user to Billie: a new
 * team member with the invited role, or (for someone already on the team)
 * the same account, now signed in through this Neon Auth user.
 */
export async function acceptInvitation(
  token: string,
  authUser: AuthUser,
  startedAt: Date,
): Promise<string> {
  return db.transaction(async (tx) => {
    const [inv] = await tx
      .update(invitations)
      .set({ acceptedAt: new Date() })
      .where(
        and(
          eq(invitations.tokenHash, hashToken(token)),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!inv)
      throw new AccountError(
        "This link has expired or was already used. Ask a super admin for a new one.",
      );
    if (normaliseEmail(authUser.email) !== inv.email)
      throw new AccountError("This link is for a different email address.");
    // Super admins invite anyone. An event manager's invitation is only ever
    // for a new agent (inviteToBot), onto bots they still work on (below).
    let managerInvite = false;
    if (inv.invitedBy) {
      const inviter = await tx.query.users.findFirst({ where: eq(users.id, inv.invitedBy) });
      const byManager =
        inviter?.status === "active" && inviter.role === "editor" && inv.role === "agent";
      if (!inviter || inviter.status !== "active" || (inviter.role !== "admin" && !byManager))
        throw new AccountError(
          "This invitation is no longer valid. Ask a super admin for a new one.",
        );
      managerInvite = byManager;
    }
    // Whoever this Neon Auth user was linked to before stops being them.
    await tx
      .update(users)
      .set({ authUserId: null, linkedAt: null })
      .where(and(eq(users.authUserId, authUser.id), sql`${users.email} <> ${inv.email}`));
    const existing = await tx.query.users.findFirst({ where: eq(users.email, inv.email) });
    // An event manager's link never signs in an existing account.
    if (existing && managerInvite)
      throw new AccountError(
        "This invitation is no longer valid. Ask a super admin for a new one.",
      );
    let id: string;
    if (existing) {
      if (existing.status !== "active")
        throw new AccountError("This account is suspended. Ask a super admin to reactivate it.");
      await tx
        .update(users)
        .set({ authUserId: authUser.id, linkedAt: startedAt })
        .where(eq(users.id, existing.id));
      id = existing.id;
    } else {
      const [u] = await tx
        .insert(users)
        .values({
          authUserId: authUser.id,
          linkedAt: startedAt,
          email: inv.email,
          fullName: inv.fullName,
          role: inv.role,
        })
        .returning({ id: users.id });
      id = u.id;
    }
    // The bots they were invited onto, if they still exist (and, from an
    // event manager, only those the event manager still works on).
    const chosen = (inv.botIds as string[]) ?? [];
    if (chosen.length) {
      const live = await tx
        .select({ id: bots.id })
        .from(bots)
        .where(
          and(
            inArray(bots.id, chosen),
            isNull(bots.deletedAt),
            managerInvite && inv.invitedBy
              ? sql`EXISTS (SELECT 1 FROM ${botMembers} m WHERE m.bot_id = ${bots.id} AND m.user_id = ${inv.invitedBy})`
              : undefined,
          ),
        );
      for (const b of live) await addToBot(tx, b.id, id, inv.invitedBy);
    }
    await writeAudit(tx, {
      actorUserId: id,
      entityType: "user",
      entityId: id,
      action: existing ? "update" : "create",
      summary: existing ? "Signed in again from a new link" : `Joined the team as ${inv.role}`,
    });
    return id;
  });
}

/** Open invitations someone sent stop working when they can no longer invite. */
async function revokeInvitationsFrom(tx: Tx, userId: string): Promise<void> {
  await tx
    .update(invitations)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(invitations.invitedBy, userId),
        isNull(invitations.acceptedAt),
        isNull(invitations.revokedAt),
      ),
    );
}

export async function changeRole(actor: Actor, userId: string, role: Role): Promise<void> {
  if (userId === actor.id) throw new AccountError("You can't change your own role.");
  await db.transaction(async (tx) => {
    const [u] = await tx.update(users).set({ role }).where(eq(users.id, userId)).returning();
    if (!u) throw new AccountError("That person isn't on the team.");
    if (role !== "admin") await revokeInvitationsFrom(tx, u.id);
    await writeAudit(tx, {
      actorUserId: actor.id,
      entityType: "user",
      entityId: u.id,
      action: "role_change",
      summary: `Made ${u.fullName} ${role}`,
    });
  });
}

/** Suspended people are refused on their very next request (lib/auth/actor.ts). */
export async function setSuspended(
  actor: Actor,
  userId: string,
  suspended: boolean,
): Promise<void> {
  if (userId === actor.id) throw new AccountError("You can't suspend yourself.");
  await db.transaction(async (tx) => {
    const [u] = await tx
      .update(users)
      .set({ status: suspended ? "suspended" : "active" })
      .where(eq(users.id, userId))
      .returning();
    if (!u) throw new AccountError("That person isn't on the team.");
    if (suspended) await revokeInvitationsFrom(tx, u.id);
    await writeAudit(tx, {
      actorUserId: actor.id,
      entityType: "user",
      entityId: u.id,
      action: "status_change",
      summary: `${suspended ? "Suspended" : "Reactivated"} ${u.fullName}`,
    });
  });
}

export async function openInvitationFor(email: string): Promise<boolean> {
  const invited = await db.query.invitations.findFirst({
    where: and(
      eq(invitations.email, normaliseEmail(email)),
      isNull(invitations.acceptedAt),
      isNull(invitations.revokedAt),
      gt(invitations.expiresAt, new Date()),
    ),
    columns: { id: true },
  });
  return Boolean(invited);
}

/** For the Neon Auth sign-up check: may this email create an account? */
export async function signUpAllowed(email: string): Promise<boolean> {
  const e = normaliseEmail(email);
  if (await openInvitationFor(e)) return true;
  return !(await hasAnyUser()) && firstAdminAllowed(e);
}

export async function revokeInvitation(actor: Actor, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [inv] = await tx
      .update(invitations)
      .set({ revokedAt: new Date() })
      .where(and(eq(invitations.id, id), isNull(invitations.acceptedAt)))
      .returning({ email: invitations.email });
    if (!inv) return;
    await writeAudit(tx, {
      actorUserId: actor.id,
      entityType: "invitation",
      entityId: id,
      action: "status_change",
      summary: `Cancelled the invitation for ${inv.email}`,
    });
  });
}
