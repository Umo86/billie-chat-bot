import { describe, expect, it } from "vitest";
import { updateBot, takenSlugs } from "@/lib/bots/service";
import { botById, botBySlug } from "@/lib/bots/load";
import { frameAncestorsFor } from "@/lib/chat/frame-policy";
import { uniqueSlug } from "@/lib/bots/slug";
import { hasDb, makeBot, makeUser } from "../helpers/db";

describe.skipIf(!hasDb)("renaming a bot changes its chat address", () => {
  it("moves the address to the new name and keeps the old one working", async () => {
    const admin = await makeUser("admin");
    const { bot } = await makeBot({ name: "Exhibitor Help" });
    const old = bot.slug;
    const name = `Stand Help ${bot.id.slice(0, 6)}`;
    await updateBot(admin, bot.id, { name });

    const after = (await botById(bot.id))!;
    expect(after.slug).toBe(uniqueSlug(name, []));
    expect(after.previousSlugs).toEqual([old]);
    expect((await botBySlug(after.slug))?.id).toBe(bot.id);
    expect((await botBySlug(old))?.id).toBe(bot.id);
  });

  it("keeps old website code allowed on the bot's websites", async () => {
    const admin = await makeUser("admin");
    const { bot } = await makeBot();
    await updateBot(admin, bot.id, { domains: ["ukconstructionweek.com"] });
    await updateBot(admin, bot.id, { name: `Show Help ${bot.id.slice(0, 6)}` });
    expect(await frameAncestorsFor(bot.slug)).toContain("ukconstructionweek.com");
  });

  it("never gives another bot an old address", async () => {
    const admin = await makeUser("admin");
    const { bot } = await makeBot();
    await updateBot(admin, bot.id, { name: `Moved On ${bot.id.slice(0, 6)}` });
    expect(await takenSlugs()).toContain(bot.slug);
    expect(uniqueSlug(bot.slug, await takenSlugs())).not.toBe(bot.slug);
  });

  it("leaves the address alone when only the name's case or spacing changes", async () => {
    const admin = await makeUser("admin");
    const { bot } = await makeBot();
    const name = `Case Test ${bot.id.slice(0, 6)}`;
    await updateBot(admin, bot.id, { name });
    const first = (await botById(bot.id))!;
    await updateBot(admin, bot.id, { name: name.toUpperCase() });
    const second = (await botById(bot.id))!;
    expect(second.slug).toBe(first.slug);
    expect(second.previousSlugs).toEqual(first.previousSlugs);
  });

  it("takes an old address back when renamed back", async () => {
    const admin = await makeUser("admin");
    const { bot } = await makeBot();
    const a = `Back Again ${bot.id.slice(0, 6)}`;
    const b = `Somewhere Else ${bot.id.slice(0, 6)}`;
    await updateBot(admin, bot.id, { name: a });
    const atA = (await botById(bot.id))!.slug;
    await updateBot(admin, bot.id, { name: b });
    await updateBot(admin, bot.id, { name: a });
    const now = (await botById(bot.id))!;
    expect(now.slug).toBe(atA);
    expect(now.previousSlugs).not.toContain(atA);
    expect(now.previousSlugs).toContain(bot.slug);
  });
});
