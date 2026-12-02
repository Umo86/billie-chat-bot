import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { derivedSecret } from "@/lib/auth/config";

/**
 * A ticket for one large upload in parts: which file, which R2 upload, which
 * knowledge base, who started it, how big, and until when. Billie signs it
 * (HMAC-SHA256, a key derived from CRON_SECRET) when the upload starts, after
 * the permission checks, so each part and the final step only need to check
 * the signature, that the same person is signed in, and the sizes. Nobody
 * can aim a part at another file or another bot's knowledge.
 */
export type UploadTicket = {
  key: string;
  uploadId: string;
  kbId: string;
  actorId: string;
  size: number;
  /** Milliseconds since 1970. */
  expires: number;
};

export const TICKET_MS = 60 * 60_000;

function mac(body: string, env?: Record<string, string | undefined>): Buffer | null {
  const secret = derivedSecret("file-upload", env);
  return secret ? createHmac("sha256", secret).update(body).digest() : null;
}

export function signTicket(
  t: UploadTicket,
  env?: Record<string, string | undefined>,
): string | null {
  const body = Buffer.from(JSON.stringify(t)).toString("base64url");
  const sig = mac(body, env);
  return sig ? `${body}.${sig.toString("base64url")}` : null;
}

export function readTicket(
  ticket: string,
  actorId: string,
  now = Date.now(),
  env?: Record<string, string | undefined>,
): UploadTicket | null {
  if (typeof ticket !== "string" || ticket.length > 2000) return null;
  const [body, sig, extra] = ticket.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const expected = mac(body, env);
  const given = Buffer.from(sig, "base64url");
  if (!expected || given.length !== expected.length || !timingSafeEqual(given, expected))
    return null;
  let t: UploadTicket;
  try {
    t = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as UploadTicket;
  } catch {
    return null;
  }
  if (t.actorId !== actorId || !(t.expires > now)) return null;
  if (typeof t.key !== "string" || !t.key.startsWith("sources/")) return null;
  return t;
}
