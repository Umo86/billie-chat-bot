import { expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { conversations, users } from "@/lib/db/schema";
import { makeBot, makeUser, putOnBot, hasDb } from "../helpers/db";
import {
  visitorMessage,
  submitDetails,
  cleanContact,
  conversationForToken,
  visitorUpdates,
  staffReply,
} from "@/lib/conversations/service";
import { notifyHandover, sendAlertEmail } from "@/lib/alerts/notify";
import { sendEmail } from "@/lib/email/send";
import { myBotIds } from "@/lib/auth/bots";
import { supportQueue } from "@/lib/bots/queries";
import { handoverFields } from "@/lib/bots/defaults";
vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn(async () => {}) }));
it.skipIf(!hasDb)(
  "collects on an unanswered out-of-hours question, queues privately and only alerts the active bot agent",
  async () => {
    vi.stubEnv("BILLIE_ANSWER_MODE", "manual");
    try {
      const { bot } = await makeBot();
      const agent = await makeUser("agent"),
        other = await makeUser("agent");
      await putOnBot(bot.id, agent.id);
      bot.rules.hours.days = [];
      bot.rules.collect = ["name", "email", "stand"];
      const liveBot = {
        ...bot,
        rules: {
          ...bot.rules,
          hours: { days: [0, 1, 2, 3, 4, 5, 6], start: "00:00", end: "23:59" },
        },
      };
      const live = await visitorMessage({
        bot: liveBot,
        conversation: null,
        channel: "web",
        text: "Can I talk to a human please?",
      });
      expect(live.status).toBe("waiting");
      await staffReply(agent, live.conversationId, "Hello, how can I help?");
      const turn = await visitorMessage({
        bot,
        conversation: null,
        channel: "hosted",
        text: "Who handles our custom rigging?",
      });
      expect(turn.status).toBe("collecting");
      expect(turn.form?.fields).toEqual(["name", "email", "phone", "stand"]);
      const saved = await conversationForToken(turn.token!, bot.id);
      expect((await visitorUpdates(bot, saved!, null)).form).toEqual(turn.form);
      const bad = cleanContact(handoverFields(bot), { phone: "------", email: "x" }, true);
      expect(Object.keys(bad.errors).sort()).toEqual(["email", "name", "phone", "stand"]);
      const contact = {
        name: "Test Agent",
        phone: "+44 20 7946 0113",
        email: "demo@example.test",
        stand: "K14",
      };
      const details = cleanContact(handoverFields(bot), contact, true);
      expect(details.errors).toEqual({});
      await submitDetails(bot, turn.conversationId, details.contact);
      vi.stubEnv("EMAIL_FROM", "support@example.test");
      vi.stubEnv("RESEND_API_KEY", "mock-only");
      await notifyHandover(turn.conversationId, "ticket");
      expect(
        (
          await db.query.conversations.findFirst({
            where: eq(conversations.id, turn.conversationId),
          })
        )?.assignedTo,
      ).toBe(agent.id);
      expect(await supportQueue(await myBotIds(agent))).toMatchObject([
        { id: turn.conversationId, contact, question: "Who handles our custom rigging?" },
      ]);
      expect(await supportQueue(await myBotIds(other))).toEqual([]);
      await sendAlertEmail(turn.conversationId, "ticket");
      expect(sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: agent.email,
          text: expect.stringContaining("/inbox?c=" + turn.conversationId),
        }),
      );
      expect(JSON.stringify(vi.mocked(sendEmail).mock.calls)).not.toContain(contact.phone);
      await db.update(users).set({ status: "suspended" }).where(eq(users.id, agent.id));
      vi.mocked(sendEmail).mockClear();
      await sendAlertEmail(turn.conversationId, "ticket");
      expect(vi.mocked(sendEmail).mock.calls.some(([m]) => m.to === agent.email)).toBe(false);
      vi.stubEnv("RESEND_API_KEY", "");
      const admin = await makeUser("admin");
      expect(
        (await staffReply(admin, turn.conversationId, "Please call the rigging team.")).via,
      ).toBe("chat");
      expect(await supportQueue([bot.id])).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  },
);
