import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { botMembers, invitations, users } from "@/lib/db/schema";
import { setBotPeople } from "@/lib/bots/people";
import { acceptInvitation, changeRole, inviteToBot } from "@/lib/team/accounts";
import { can, ROLE_LABEL } from "@/lib/authz";
import { hasDb, makeBot, makeUser, putOnBot } from "../helpers/db";

const email = () => `${randomUUID().slice(0, 8)}@media10.test`;
const tokenOf = (link: string) => link.split("/invite/")[1];
const onBot = async (botId: string) =>
  (await db.select().from(botMembers).where(eq(botMembers.botId, botId))).map((r) => r.userId);

describe("role names", () => {
  it("shows admins as super admins and editors as event managers", () => {
    expect(ROLE_LABEL).toEqual({ admin: "Super admin", editor: "Event manager", agent: "Agent" });
  });

  it("lets event managers manage their bots' agents, never the team", () => {
    const manager = { id: "m", email: "m@x", name: "M", role: "editor", status: "active" } as const;
    const agent = { ...manager, role: "agent" } as const;
    expect(can(manager, "team.bot")).toBe(true);
    expect(can(manager, "team.manage")).toBe(false);
    expect(can(agent, "team.bot")).toBe(false);
  });
});

describe.skipIf(!hasDb)("event managers and the agents on their bots", () => {
  it("lets an event manager add and remove agents, but not event managers", async () => {
    const { bot } = await makeBot();
    const manager = await makeUser("editor");
    const otherManager = await makeUser("editor");
    const agentA = await makeUser("agent");
    const agentB = await makeUser("agent");
    await putOnBot(bot.id, manager.id);
    await putOnBot(bot.id, otherManager.id);
    await putOnBot(bot.id, agentA.id);

    // Swaps agent A for agent B; leaving the other event manager out doesn't remove them.
    await setBotPeople(manager, bot.id, [manager.id, agentB.id]);
    expect((await onBot(bot.id)).sort()).toEqual([manager.id, otherManager.id, agentB.id].sort());

    // Adding another event manager is a super admin's job.
    const newcomer = await makeUser("editor");
    await expect(setBotPeople(manager, bot.id, [newcomer.id])).rejects.toThrow(/super admin/);
    expect(await onBot(bot.id)).not.toContain(newcomer.id);

    // A super admin still sets everyone.
    const admin = await makeUser("admin");
    await setBotPeople(admin, bot.id, [agentB.id]);
    expect(await onBot(bot.id)).toEqual([agentB.id]);
  });

  it("puts an existing agent straight on the bot, with no link", async () => {
    const { bot } = await makeBot();
    const manager = await makeUser("editor");
    await putOnBot(bot.id, manager.id);
    const agent = await makeUser("agent");
    expect(await inviteToBot(manager, bot.id, { email: agent.email, name: "" })).toEqual({
      added: true,
    });
    expect(await onBot(bot.id)).toContain(agent.id);
  });

  it("never makes a sign-in link for someone already on the team as more than an agent", async () => {
    const { bot } = await makeBot();
    const manager = await makeUser("editor");
    await putOnBot(bot.id, manager.id);
    const admin = await makeUser("admin");
    const otherManager = await makeUser("editor");
    await expect(inviteToBot(manager, bot.id, { email: admin.email, name: "" })).rejects.toThrow(
      /super admin/,
    );
    await expect(
      inviteToBot(manager, bot.id, { email: otherManager.email, name: "" }),
    ).rejects.toThrow(/event manager/);
    const links = await db.select().from(invitations).where(eq(invitations.invitedBy, manager.id));
    expect(links).toEqual([]);
  });

  it("invites a new person as an agent on that bot only", async () => {
    const { bot } = await makeBot();
    const { bot: elsewhere } = await makeBot();
    const manager = await makeUser("editor");
    await putOnBot(bot.id, manager.id);
    const address = email();
    const result = await inviteToBot(manager, bot.id, { email: address, name: "Priya Shah" });
    if (!("link" in result)) throw new Error("expected a link");
    const id = await acceptInvitation(
      tokenOf(result.link),
      { id: randomUUID(), email: address, name: "Priya" },
      new Date(),
    );
    const row = await db.query.users.findFirst({ where: eq(users.id, id) });
    expect(row?.role).toBe("agent");
    expect(await onBot(bot.id)).toContain(id);
    expect(await onBot(elsewhere.id)).not.toContain(id);
  });

  it("drops the bot from the link if the event manager has left it", async () => {
    const { bot } = await makeBot();
    const manager = await makeUser("editor");
    await putOnBot(bot.id, manager.id);
    const address = email();
    const result = await inviteToBot(manager, bot.id, { email: address, name: "" });
    if (!("link" in result)) throw new Error("expected a link");
    await db
      .delete(botMembers)
      .where(and(eq(botMembers.botId, bot.id), eq(botMembers.userId, manager.id)));
    const id = await acceptInvitation(
      tokenOf(result.link),
      { id: randomUUID(), email: address, name: "" },
      new Date(),
    );
    expect(await onBot(bot.id)).not.toContain(id);
  });

  it("stops an event manager's links working once they're no longer one", async () => {
    const { bot } = await makeBot();
    const manager = await makeUser("editor");
    await putOnBot(bot.id, manager.id);
    const address = email();
    const result = await inviteToBot(manager, bot.id, { email: address, name: "" });
    if (!("link" in result)) throw new Error("expected a link");
    const admin = await makeUser("admin");
    await changeRole(admin, manager.id, "agent");
    await expect(
      acceptInvitation(
        tokenOf(result.link),
        { id: randomUUID(), email: address, name: "" },
        new Date(),
      ),
    ).rejects.toThrow(/expired|no longer valid/);
  });

  it("refuses an event manager's link for someone who has since joined another way", async () => {
    const { bot } = await makeBot();
    const manager = await makeUser("editor");
    await putOnBot(bot.id, manager.id);
    const address = email();
    const result = await inviteToBot(manager, bot.id, { email: address, name: "" });
    if (!("link" in result)) throw new Error("expected a link");
    // Meanwhile a super admin made them an event manager.
    await db.insert(users).values({ email: address, fullName: "X", role: "editor" });
    await expect(
      acceptInvitation(
        tokenOf(result.link),
        { id: randomUUID(), email: address, name: "" },
        new Date(),
      ),
    ).rejects.toThrow(/no longer valid/);
  });
});
