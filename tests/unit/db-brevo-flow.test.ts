import { expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { makeBot, makeUser, putOnBot, hasDb } from "../helpers/db";
import { visitorMessage, submitDetails, staffReply } from "@/lib/conversations/service";
import { deliverStaffReply } from "@/lib/conversations/delivery";
import { notifyHandover, sendAlertEmail } from "@/lib/alerts/notify";
import { createInvitation } from "@/lib/team/accounts";

it.skipIf(!hasDb)(
  "routes invitations, private alerts and replies to separate Brevo recipients",
  async () => {
    vi.stubEnv("BILLIE_ANSWER_MODE", "manual");
    vi.stubEnv("BREVO_API_KEY", "test-key");
    vi.stubEnv("BREVO_SENDER", "owner@example.org");
    vi.stubEnv("BREVO_LIVE", "true");
    const sent: { to: { email: string }[]; textContent: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, opts: RequestInit) => {
      if (url !== "https://api.brevo.com/v3/smtp/email") throw Error("Unexpected request");
      sent.push(JSON.parse(String(opts.body)));
      return Response.json({ messageId: "test" }, { status: 201 });
    });
    try {
      const admin = await makeUser("admin");
      const email = randomUUID() + "@example.org";
      const invite = await createInvitation(admin, { email, name: "Test Person", role: "agent" });
      expect(invite.emailed).toBe(true);
      expect(sent[0].to).toEqual([{ email }]);
      expect(sent[0].textContent).toContain(invite.link);
      const { bot } = await makeBot();
      const agent = await makeUser("agent");
      await putOnBot(bot.id, agent.id);
      bot.rules.hours.days = [];
      const chat = await visitorMessage({
        bot,
        conversation: null,
        channel: "hosted",
        text: "Who handles our custom rigging?",
      });
      const contact = {
        name: "Demo Exhibitor",
        email: "demo@example.org",
        phone: "+44 20 7946 0113",
        stand: "K14",
      };
      await submitDetails(bot, chat.conversationId, contact);
      await notifyHandover(chat.conversationId, "ticket");
      await sendAlertEmail(chat.conversationId, "ticket");
      expect(sent[1].to).toEqual([{ email: agent.email }]);
      expect(sent[1].textContent).toContain("/inbox?c=" + chat.conversationId);
      expect(sent[1].textContent).not.toContain(contact.phone);
      const reply = await staffReply(agent, chat.conversationId, "Demo support response");
      expect(reply.via).toBe("email");
      await deliverStaffReply(reply.message.id, "email");
      expect(sent[2].to).toEqual([{ email: contact.email }]);
      expect(sent[2].textContent).toContain("Demo support response");
      expect(sent).toHaveLength(3);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  },
);
