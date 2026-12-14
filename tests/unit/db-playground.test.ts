import { describe, expect, it } from "vitest";
import { playgroundUrl, playKey, playKeyValid } from "@/lib/chat/playground";
import { chatBot } from "@/lib/chat/public";
import { hasDb, makeBot } from "../helpers/db";

describe("Playground keys", () => {
  it("are fixed per bot and different between bots", () => {
    const a = playKey("bot-a");
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(playKey("bot-a")).toBe(a);
    expect(playKey("bot-b")).not.toBe(a);
  });

  it("only accept the bot's own key", () => {
    const a = playKey("bot-a")!;
    expect(playKeyValid("bot-a", a)).toBe(true);
    expect(playKeyValid("bot-b", a)).toBe(false);
    expect(playKeyValid("bot-a", null)).toBe(false);
    expect(playKeyValid("bot-a", "")).toBe(false);
    expect(playKeyValid("bot-a", `${a}x`)).toBe(false);
    expect(playKeyValid("bot-a", "A".repeat(24))).toBe(false);
  });

  it("make a link with the bot's address and key", () => {
    const url = playgroundUrl({ id: "bot-a", slug: "ukcw-help" });
    expect(url).toMatch(new RegExp(`/play/ukcw-help/${playKey("bot-a")}$`));
  });
});

describe.skipIf(!hasDb)("chatting on the Playground", () => {
  it("lets testers with the key chat with a draft bot, as a test chat", async () => {
    const { bot } = await makeBot({ status: "draft" });
    const found = await chatBot(bot.slug, "play", playKey(bot.id));
    expect(found).not.toBeInstanceOf(Response);
    if (found instanceof Response) return;
    expect(found.channel).toBe("try");
    expect(found.playground).toBe(true);
  });

  it("refuses a wrong key, or another bot's key", async () => {
    const { bot } = await makeBot({ status: "draft" });
    const { bot: other } = await makeBot({ status: "live" });
    for (const key of [null, "A".repeat(24), playKey(other.id)]) {
      const found = await chatBot(bot.slug, "play", key);
      expect(found).toBeInstanceOf(Response);
      expect((found as Response).status).toBe(404);
    }
  });

  it("never treats a live bot's visitors as testers without the key", async () => {
    const { bot } = await makeBot({ status: "live" });
    const found = await chatBot(bot.slug, "web");
    if (found instanceof Response) throw new Error("expected the bot");
    expect(found.channel).toBe("web");
    expect(found.playground).toBe(false);
  });
});
