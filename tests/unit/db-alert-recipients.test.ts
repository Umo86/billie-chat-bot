import { expect, it, vi } from "vitest";
import { makeBot, makeUser, putOnBot, hasDb } from "../helpers/db";
import { saveSupportAlerts } from "@/lib/bots/support-alerts";
import { visitorMessage, submitDetails } from "@/lib/conversations/service";
import { notifyHandover, sendAlertEmail } from "@/lib/alerts/notify";
import { botById } from "@/lib/bots/load";
import { updateBot } from "@/lib/bots/service";
import { copyBot } from "@/lib/bots/copy";
import { supportQueue } from "@/lib/bots/queries";
import { myBotIds } from "@/lib/auth/bots";
import { sendEmail } from "@/lib/email/send";
vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn(async () => {}) }));
it.skipIf(!hasDb)(
  "keeps a private dashboard task and separately emails the lead and bot-specific addresses",
  async () => {
    vi.stubEnv("BILLIE_ANSWER_MODE", "manual");
    vi.stubEnv("BREVO_API_KEY", "test");
    vi.stubEnv("BREVO_SENDER", "sender@example.org");
    vi.stubEnv("BREVO_LIVE", "true");
    try {
      const { bot } = await makeBot();
      const admin = await makeUser("admin"),
        agent = await makeUser("agent"),
        other = await makeUser("agent");
      await putOnBot(bot.id, agent.id);
      await expect(saveSupportAlerts(other, bot.id, "extra@example.org")).rejects.toThrow();
      await expect(saveSupportAlerts(agent, bot.id, "", admin.id)).rejects.toThrow();
      await expect(saveSupportAlerts(admin, bot.id, "", other.id)).rejects.toThrow();
      await expect(saveSupportAlerts(agent, bot.id, "bad address")).rejects.toThrow();
      await saveSupportAlerts(admin, bot.id, "", admin.id);
      await saveSupportAlerts(agent, bot.id, "Extra@example.org,extra@example.org; " + admin.email);
      bot.rules.hours.days = [];
      await updateBot(admin, bot.id, { rules: bot.rules });
      const saved = await botById(bot.id);
      expect(saved?.rules.supportAlerts?.ownerId).toBe(admin.id);
      const chat = await visitorMessage({
        bot: saved!,
        conversation: null,
        channel: "hosted",
        text: "Who handles our custom rigging?",
      });
      expect(chat.status).toBe("collecting");
      const contact = {
        name: "Test Person",
        email: "demo@example.test",
        phone: "+44 20 7946 0113",
        stand: "T001",
      };
      await submitDetails(bot, chat.conversationId, contact);
      await notifyHandover(chat.conversationId, "ticket");
      await sendAlertEmail(chat.conversationId, "ticket");
      const sent = vi.mocked(sendEmail).mock.calls.map(([m]) => m);
      expect(sent.map((m) => m.to).sort()).toEqual(
        [admin.email.toLowerCase(), "extra@example.org"].sort(),
      );
      expect(JSON.stringify(sent)).not.toContain(contact.email);
      expect(await supportQueue([bot.id])).toMatchObject([
        { id: chat.conversationId, contact, owner: admin.name },
      ]);
      expect(await supportQueue(await myBotIds(other))).toEqual([]);
      const copy = await copyBot(admin, bot.id, { name: "Copy", showName: "Demo" });
      expect((await botById(copy))?.rules.supportAlerts).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  },
);
