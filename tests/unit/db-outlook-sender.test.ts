import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { db, query } from "@/lib/db/client";
import { startOutlook, finishOutlook, disconnectOutlook, emailReady } from "@/lib/email/outlook";
import { sendEmail } from "@/lib/email/send";
const email = "sender-test@outlook.com";
const response = (body: object) => Response.json(body);
const token = {
  scope: "Mail.Send User.Read",
  access_token: "test-access",
  refresh_token: "test-refresh",
  expires_in: 3600,
};
function setup() {
  const session = startOutlook("admin");
  const params = new URL(session.url).searchParams;
  params.set("code", "fake-code");
  return { session, params };
}
describe.skipIf(!process.env.TEST_DATABASE_URL)("Outlook sender", () => {
  const fetcher = vi.fn();
  beforeEach(async () => {
    vi.stubEnv("OUTLOOK_CLIENT_ID", "test-id");
    vi.stubEnv("OUTLOOK_CLIENT_SECRET", "test-secret");
    vi.stubEnv("OUTLOOK_SENDER", email);
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.org");
    vi.stubGlobal("fetch", fetcher.mockReset());
    await db.execute(
      sql`create temporary table if not exists outlook_sender(id integer primary key, credentials text not null)`,
    );
  });
  afterEach(async () => {
    await disconnectOutlook();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("requires the initiating admin and state before redeeming a code", async () => {
    const { session, params } = setup();
    expect(params.get("scope")).not.toContain("Mail.Read");
    expect(params.get("code_challenge_method")).toBe("S256");
    await expect(finishOutlook("other", session.cookie, params)).rejects.toThrow();
    params.set("state", "wrong");
    await expect(finishOutlook("admin", session.cookie, params)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("rejects a different account", async () => {
    const { session, params } = setup();
    fetcher
      .mockResolvedValueOnce(response(token))
      .mockResolvedValueOnce(response({ mail: "other@outlook.com" }));
    await expect(finishOutlook("admin", session.cookie, params)).rejects.toThrow("Wrong Outlook");
    expect(await emailReady()).toBe(false);
  });
  it("encrypts credentials, refreshes and sends through Graph, then disconnects", async () => {
    const { session, params } = setup();
    fetcher
      .mockResolvedValueOnce(response({ ...token, expires_in: 0 }))
      .mockResolvedValueOnce(response({ mail: email }))
      .mockResolvedValueOnce(response(token))
      .mockResolvedValueOnce(response({ mail: email }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    await finishOutlook("admin", session.cookie, params);
    expect(await emailReady()).toBe(true);
    const [row] = await query<{ credentials: string }>(
      db,
      sql`select credentials from outlook_sender`,
    );
    expect(row.credentials).not.toContain(token.refresh_token);
    await sendEmail({
      to: ["a@example.com", "b@example.com"],
      subject: "Test",
      text: "body",
      html: "<p>body</p>",
      replyTo: "reply@example.com",
    });
    const [url, opts] = fetcher.mock.calls[4];
    expect(url).toBe("https://graph.microsoft.com/v1.0/me/sendMail");
    expect(JSON.parse(opts.body).message).toMatchObject({
      body: { contentType: "HTML" },
      toRecipients: [
        { emailAddress: { address: "a@example.com" } },
        { emailAddress: { address: "b@example.com" } },
      ],
      replyTo: [{ emailAddress: { address: "reply@example.com" } }],
    });
    await disconnectOutlook();
    expect(await emailReady()).toBe(false);
  });
  it("disables delivery when consent is revoked", async () => {
    const { session, params } = setup();
    fetcher
      .mockResolvedValueOnce(response({ ...token, expires_in: 0 }))
      .mockResolvedValueOnce(response({ mail: email }))
      .mockResolvedValueOnce(Response.json({ error: "invalid_grant" }, { status: 400 }));
    await finishOutlook("admin", session.cookie, params);
    await expect(sendEmail({ to: email, subject: "Test", text: "test" })).rejects.toThrow(
      "Reconnect",
    );
    expect(await emailReady()).toBe(false);
  });
  it("does not retry a refused send through another service", async () => {
    const { session, params } = setup();
    fetcher
      .mockResolvedValueOnce(response(token))
      .mockResolvedValueOnce(response({ mail: email }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    await finishOutlook("admin", session.cookie, params);
    await expect(sendEmail({ to: email, subject: "Test", text: "test" })).rejects.toThrow("403");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
