import "server-only";
import { brevoSelected, brevoLive } from "./brevo";
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, query } from "@/lib/db/client";
import { appUrl, emailConfigured } from "@/lib/config";
import type { OutgoingEmail } from "./send";

const authority = "https://login.microsoftonline.com/consumers/oauth2/v2.0/";
const graph = "https://graph.microsoft.com/v1.0/me";
const scope =
  "offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send";
export const callback = () => appUrl() + "/api/outlook/callback";
export const sender = () => process.env.OUTLOOK_SENDER?.trim().toLowerCase() || "";
const client = () => process.env.OUTLOOK_CLIENT_ID?.trim() || "";
const secret = () => process.env.OUTLOOK_CLIENT_SECRET?.trim() || "";
export function outlookSetup() {
  return Boolean(
    client() &&
    secret() &&
    /^[^\s@]+@outlook\.com$/.test(sender()) &&
    /^https:\/\//.test(callback()),
  );
}
function key() {
  if (!outlookSetup()) throw Error("Outlook configuration incomplete");
  return createHash("sha256")
    .update(JSON.stringify(["billie-outlook-v1", client(), sender(), secret()]))
    .digest();
}
function seal(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}
function open(value: string) {
  const data = Buffer.from(value, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
}
export function startOutlook(actor: string) {
  const state = randomBytes(32).toString("base64url"),
    verifier = randomBytes(48).toString("base64url");
  const params = new URLSearchParams({
    client_id: client(),
    redirect_uri: callback(),
    response_type: "code",
    response_mode: "query",
    scope,
    state,
    login_hint: sender(),
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  return {
    url: authority + "authorize?" + params,
    cookie: seal(JSON.stringify({ actor, state, verifier, until: Date.now() + 600000 })),
  };
}
async function microsoft(url: string, options: RequestInit) {
  return fetch(url, {
    ...options,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
}
class Reconnect extends Error {}
async function exchange(grant: Record<string, string>) {
  const r = await microsoft(authority + "token", {
    method: "POST",
    body: new URLSearchParams({ client_id: client(), client_secret: secret(), scope, ...grant }),
  });
  const t = await r.json();
  if (t.error === "invalid_grant" || t.error === "invalid_client")
    throw new Reconnect("Reconnect Outlook");
  if (
    !r.ok ||
    !t.access_token ||
    !t.refresh_token ||
    !/(^|[ /])Mail\.Send( |$)/i.test(t.scope || "")
  )
    throw Error("Outlook permission unavailable");
  return {
    access: String(t.access_token),
    refresh: String(t.refresh_token),
    until: Date.now() + Math.max(0, Number(t.expires_in || 0) - 120) * 1000,
  };
}
async function checkAccount(access: string) {
  const r = await microsoft(graph + "?$select=mail,userPrincipalName", {
    headers: { Authorization: "Bearer " + access },
  });
  if (!r.ok) throw Error("Cannot verify Outlook account");
  const user = await r.json();
  if ((user.mail || user.userPrincipalName || "").toLowerCase() !== sender())
    throw new Reconnect("Wrong Outlook account");
}
export async function finishOutlook(actor: string, cookie: string, params: URLSearchParams) {
  const s = JSON.parse(open(cookie));
  const code = params.get("code");
  if (!code || params.get("state") !== s.state || s.actor !== actor || Date.now() >= s.until)
    throw Error("Invalid Outlook session");
  const token = await exchange({
    grant_type: "authorization_code",
    code,
    code_verifier: s.verifier,
    redirect_uri: callback(),
  });
  await checkAccount(token.access);
  const encrypted = seal(JSON.stringify(token));
  await db.execute(sql`insert into outlook_sender (id,credentials) values (1,${encrypted})
 on conflict (id) do update set credentials=excluded.credentials`);
}
export async function disconnectOutlook() {
  await db.execute(sql`delete from outlook_sender where id=1`);
}
export async function emailReady() {
  if (brevoSelected()) return brevoLive();
  if (!sender()) return emailConfigured();
  if (!outlookSetup()) return false;
  try {
    const [row] = await query<{ credentials: string }>(
      db,
      sql`select credentials from outlook_sender where id=1`,
    );
    return Boolean(row && JSON.parse(open(row.credentials)).refresh);
  } catch {
    return false;
  }
}
async function accessToken() {
  // Serialize refreshes across server instances. Disconnect on revoked grants.
  const result = await db.transaction(async (tx) => {
    const [row] = await query<{ credentials: string }>(
      tx,
      sql`select credentials from outlook_sender where id=1 for update`,
    );
    if (!row) return null;
    const current = JSON.parse(open(row.credentials));
    if (current.until > Date.now()) return current.access as string;
    try {
      const next = await exchange({ grant_type: "refresh_token", refresh_token: current.refresh });
      await checkAccount(next.access);
      await tx.execute(
        sql`update outlook_sender set credentials=${seal(JSON.stringify(next))} where id=1`,
      );
      return next.access;
    } catch (e) {
      if (!(e instanceof Reconnect)) throw e;
      await tx.execute(sql`delete from outlook_sender where id=1`);
      return null;
    }
  });
  if (!result) throw Error("Reconnect Outlook in Settings");
  return result;
}
export async function sendOutlook(email: OutgoingEmail) {
  const access = await accessToken();
  const recipient = (address: string) => ({ emailAddress: { address } });
  const message = {
    subject: email.subject,
    body: { contentType: email.html ? "HTML" : "Text", content: email.html || email.text },
    toRecipients: [email.to].flat().map(recipient),
    ...(email.replyTo ? { replyTo: [recipient(email.replyTo)] } : {}),
  };
  // Graph cannot deduplicate an ambiguous network failure. Do not retry here.
  const r = await microsoft(graph + "/sendMail", {
    method: "POST",
    headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
    body: JSON.stringify({ message, saveToSentItems: true }),
  });
  if (r.status !== 202) throw Error("Outlook did not accept the email (HTTP " + r.status + ")");
}
