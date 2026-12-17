import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sendEmail } from "@/lib/email/send";
import { testBrevoSender } from "@/lib/email/brevo";
import { emailReady } from "@/lib/email/outlook";

const fetcher = vi.fn();
const mail = {
  to: "agent@example.com",
  subject: "Question",
  text: "Test",
  idempotencyKey: "test-1",
};
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    fetcher
      .mockReset()
      .mockImplementation(async () => Response.json({ messageId: "test" }, { status: 201 })),
  );
  vi.stubEnv("BREVO_API_KEY", "test-key");
  vi.stubEnv("BREVO_SENDER", "owner@example.org");
  vi.stubEnv("BREVO_LIVE", "false");
  vi.stubEnv("RESEND_API_KEY", "unused");
  vi.stubEnv("EMAIL_FROM", "other@example.com");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("blocks regular mail and limits the test to the configured sender", async () => {
  expect(await emailReady()).toBe(false);
  await expect(sendEmail(mail)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  await testBrevoSender();
  expect(JSON.parse(fetcher.mock.calls[0][1].body).to).toEqual([{ email: "owner@example.org" }]);
});
it("blocks an incomplete setup even when another provider has credentials", async () => {
  vi.stubEnv("BREVO_SENDER", "");
  vi.stubEnv("BREVO_LIVE", "true");
  expect(await emailReady()).toBe(false);
  await expect(testBrevoSender()).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
it("sends the correct recipients, reply address and stable request ID when enabled", async () => {
  vi.stubEnv("BREVO_LIVE", "true");
  for (let i = 0; i < 2; i++)
    await sendEmail({ ...mail, html: "<p>Test</p>", to: [mail.to, mail.to] });
  const [url, opts] = fetcher.mock.calls[0];
  expect(url).toBe("https://api.brevo.com/v3/smtp/email");
  expect(opts.headers["api-key"]).toBe("test-key");
  const body = JSON.parse(opts.body);
  expect(body).toMatchObject({
    sender: { email: "owner@example.org" },
    to: [{ email: mail.to }],
    replyTo: { email: "owner@example.org" },
    htmlContent: "<p>Test</p>",
    textContent: "Test",
  });
  expect(body.headers.idempotencyKey).toHaveLength(36);
  expect(body.headers).toEqual(JSON.parse(fetcher.mock.calls[1][1].body).headers);
});
it.each([401, 403, 429, 500])("fails safely on HTTP %s", async (status) => {
  vi.stubEnv("BREVO_LIVE", "true");
  fetcher.mockResolvedValueOnce(Response.json({ message: "private details" }, { status }));
  await expect(sendEmail(mail)).rejects.toThrow("Brevo rejected the message (HTTP " + status + ")");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("requires a message receipt", async () => {
  fetcher.mockResolvedValueOnce(Response.json({}));
  await expect(testBrevoSender()).rejects.toThrow("No Brevo message receipt");
});
