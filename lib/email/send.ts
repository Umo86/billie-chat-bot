import "server-only";
import { brevoSelected, sendBrevo } from "./brevo";
import { emailReady, sender, sendOutlook } from "./outlook";

/** Shared outbound mail for staff and exhibitors. */
export type OutgoingEmail = {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  /** The same key never sends twice within a day (Resend), so a retry is safe. */
  idempotencyKey?: string;
};

export class EmailNotConfigured extends Error {
  constructor() {
    super("Connect an outgoing mailbox in Settings.");
    this.name = "EmailNotConfigured";
  }
}

export async function sendEmail(email: OutgoingEmail): Promise<void> {
  if (!(await emailReady())) throw new EmailNotConfigured();
  if (brevoSelected()) return sendBrevo(email);
  if (sender()) return sendOutlook(email);
  const { Resend } = await import("resend");
  const resend = new Resend(process.env.RESEND_API_KEY);
  let last = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const { error } = await resend.emails.send(
        {
          from: process.env.EMAIL_FROM!,
          to: email.to,
          subject: email.subject,
          text: email.text,
          ...(email.html ? { html: email.html } : {}),
          ...(email.replyTo ? { replyTo: email.replyTo } : {}),
        },
        email.idempotencyKey ? { idempotencyKey: email.idempotencyKey } : undefined,
      );
      if (!error) return;
      last = error.message;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
  throw new Error(`Email not sent: ${last}`);
}

/** Minimal HTML for plain-text emails: escaped, paragraphs kept. */
export function textToHtml(text: string): string {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
}
