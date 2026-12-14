import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { derivedSecret } from "@/lib/auth/config";
import { appUrl } from "@/lib/config";

/**
 * The Playground: a link to a bot's chat that anyone can open to test it,
 * even while the bot is a draft. The key in the link is signed by the
 * server, so nobody can make one for a bot without being given it.
 * Chats there are test chats: kept apart in the Inbox and reports.
 */

/** The header the chat window sends its Playground key in. */
export const PLAY_HEADER = "x-billie-play";

const KEY = /^[A-Za-z0-9_-]{24}$/;

/** The key for a bot's Playground link, or null when the server has no secret. */
export function playKey(botId: string): string | null {
  const secret = derivedSecret("playground");
  if (!secret) return null;
  return createHmac("sha256", secret).update(`play:${botId}`).digest("base64url").slice(0, 24);
}

/** True when `given` is this bot's Playground key. */
export function playKeyValid(botId: string, given: string | null | undefined): boolean {
  if (!given || !KEY.test(given)) return false;
  const expected = playKey(botId);
  if (!expected) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/** The bot's Playground address, to send to testers; null when the server has no secret. */
export function playgroundUrl(bot: { id: string; slug: string }): string | null {
  const key = playKey(bot.id);
  return key ? `${appUrl()}/play/${bot.slug}/${key}` : null;
}
