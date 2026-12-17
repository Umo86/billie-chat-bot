import "server-only";
import { createHash } from "node:crypto";
import type { OutgoingEmail } from "./send";

export const brevoSender = () => process.env.BREVO_SENDER?.trim().toLowerCase() || "";
export function brevoSelected() {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() || brevoSender() || process.env.BREVO_LIVE?.trim(),
  );
}
export function brevoConfigured() {
  return Boolean(
    process.env.BREVO_API_KEY?.trim() && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(brevoSender()),
  );
}
export function brevoLive() {
  return brevoConfigured() && process.env.BREVO_LIVE === "true";
}

function requestId(value: string) {
  const bytes = createHash("sha256")
    .update("billie-email:" + value)
    .digest();
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const id = bytes.toString("hex", 0, 16);
  return [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join(
    "-",
  );
}

async function deliver(mail: OutgoingEmail) {
  const email = brevoSender();
  const recipients = [...new Set([mail.to].flat().map((s) => s.trim().toLowerCase()))];
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    headers: {
      "api-key": process.env.BREVO_API_KEY!.trim(),
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: "Billie - Event Chat Bot", email },
      to: recipients.map((email) => ({ email })),
      replyTo: { email: mail.replyTo || email },
      subject: mail.subject,
      textContent: mail.text,
      ...(mail.html ? { htmlContent: mail.html } : {}),
      ...(mail.idempotencyKey
        ? { headers: { idempotencyKey: requestId(mail.idempotencyKey) } }
        : {}),
    }),
  });
  // Never log the response body. Errors can include recipient or sender details.
  if (!response.ok) throw new Error("Brevo rejected the message (HTTP " + response.status + ")");
  const result = await response.json();
  if (typeof result?.messageId !== "string" || !result.messageId)
    throw new Error("No Brevo message receipt");
}
export async function sendBrevo(mail: OutgoingEmail) {
  if (!brevoLive()) throw new Error("Brevo live delivery is disabled");
  await deliver(mail);
}
export async function testBrevoSender() {
  if (!brevoConfigured()) throw new Error("Brevo setup incomplete");
  await deliver({
    to: brevoSender(),
    subject: "Billie email delivery check",
    text: "This is a test from Billie. No exhibitor or customer data was included. Check the sender and reply address before enabling notifications.",
  });
}
