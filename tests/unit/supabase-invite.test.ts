import { it, expect, vi, beforeEach } from "vitest";
import { supabaseProvider } from "@/lib/auth/supabase";

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  resend: vi.fn(),
  createUser: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("@/lib/billiedb", () => ({
  billieDBConfig: () => ({ url: "https://example.test", key: "test" }),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth }) }));
vi.mock("@/lib/supabase-admin", () => ({ billieAdmin: () => ({ auth: { admin: auth } }) }));
const input = { email: "editor@example.test", password: "test-password-123", name: "Editor" };
const failed = { error: { code: "invalid_credentials" } };
const user = { id: "testid", email: input.email, email_confirmed_at: "2026-01-01" };
const jwt =
  "x." +
  Buffer.from(
    JSON.stringify({
      sub: user.id,
      role: "authenticated",
      amr: [{ method: "password", timestamp: 100 }],
    }),
  ).toString("base64url") +
  ".x";
const success = { data: { user, session: { access_token: jwt } } };
beforeEach(() => {
  vi.resetAllMocks();
  auth.createUser.mockResolvedValue({ error: null });
  auth.resend.mockResolvedValue({ error: null });
});
it("accepts a validated new member invite without a second email", async () => {
  auth.signInWithPassword.mockResolvedValueOnce(failed).mockResolvedValueOnce(success);
  expect(await supabaseProvider().signUp({ ...input, newMemberInvite: true })).toMatchObject({
    ok: true,
    data: { id: "supabase:testid" },
  });
  expect(auth.createUser).toHaveBeenCalledWith(expect.objectContaining({ email_confirm: true }));
  expect(auth.resend).not.toHaveBeenCalled();
});
it("keeps confirmation for setup", async () => {
  auth.signInWithPassword.mockResolvedValue(failed);
  expect(await supabaseProvider().signUp(input)).toMatchObject({ ok: false, code: "not_allowed" });
  expect(auth.createUser).toHaveBeenCalledWith(expect.objectContaining({ email_confirm: false }));
  expect(auth.resend).toHaveBeenCalledOnce();
});
it("does not overwrite an existing account when the password is wrong", async () => {
  auth.signInWithPassword.mockResolvedValue(failed);
  auth.createUser.mockResolvedValue({ error: { code: "email_exists" } });
  expect(await supabaseProvider().signUp({ ...input, newMemberInvite: true })).toMatchObject({
    ok: false,
    code: "user_exists",
  });
  expect(auth.resend).not.toHaveBeenCalled();
});
