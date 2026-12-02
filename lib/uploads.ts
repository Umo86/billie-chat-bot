import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { derivedSecret } from "@/lib/auth/config";

/**
 * A ticket for one large upload in parts: which file (name and type too),
 * which R2 upload, which knowledge base, who started it, how big, and until
 * when. Billie signs it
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
  /** The file's name and type as they were when the upload started. */
  name: string;
  type: string;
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
  if (typeof t.name !== "string" || typeof t.type !== "string") return null;
  return t;
}

/**
 * Reads a request body of exactly `size` bytes, and no more: stops reading
 * and gives up as soon as more arrives, so a Worker never holds a body
 * bigger than the part it expects. "short" means the body ended early.
 */
export async function readExactly(
  request: Request,
  size: number,
): Promise<ArrayBuffer | "too-big" | "short"> {
  if (!request.body) return size === 0 ? new ArrayBuffer(0) : "short";
  const out = new Uint8Array(size);
  const reader = request.body.getReader();
  let have = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (have + value.byteLength > size) {
      await reader.cancel().catch(() => undefined);
      return "too-big";
    }
    out.set(value, have);
    have += value.byteLength;
  }
  return have === size ? out.buffer : "short";
}
