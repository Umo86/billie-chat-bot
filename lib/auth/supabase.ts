import "server-only";
import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { billieAdmin } from "@/lib/supabase-admin";
import { appUrl } from "@/lib/config";
import type { AuthProvider, AuthUser } from "./provider";
import { passwordTime, supabaseConfig } from "./supabase-config";

function client(store: CookieMethodsServer, recovery = false) {
  const config = supabaseConfig();
  if (!config) throw new Error("Supabase sign-in configuration missing");
  return createServerClient(config.url, config.key, {
    cookies: store,
    cookieOptions: {
      name: recovery ? "billie-recovery" : "billie-staff",
      secure: !!process.env.VERCEL || appUrl().startsWith("https://"),
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    },
  });
}

export async function refreshStaff(request: NextRequest) {
  let response = NextResponse.next({ request });
  const auth = client({
    getAll: () => request.cookies.getAll(),
    setAll(values, headers) {
      for (const { name, value } of values) request.cookies.set(name, value);
      const previous = response;
      response = NextResponse.next({ request });
      for (const c of previous.cookies.getAll()) response.cookies.set(c);
      for (const { name, value, options } of values) response.cookies.set(name, value, options);
      for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      response.headers.set("Cache-Control", "private, no-store");
    },
  }).auth;
  // Refresh only. getSession reads untrusted cookies and cannot authorize.
  await auth.getSession();
  return response;
}

async function serverAuth(readOnly = false, recovery = false) {
  const jar = await cookies();
  return client(
    {
      getAll: () => jar.getAll(),
      setAll(values) {
        if (readOnly) return;
        for (const { name, value, options } of values) jar.set(name, value, options);
      },
    },
    recovery,
  ).auth;
}

function identity(user: User | null): AuthUser | null {
  if (!user?.email || !user.email_confirmed_at || user.is_anonymous) return null;
  return { id: "supabase:" + user.id, email: user.email, name: user.email };
}

const unavailable = {
  ok: false,
  code: "unavailable",
  message: "Sign-in is unavailable. Try again shortly.",
} as const;
const rejected = {
  ok: false,
  code: "invalid_credentials",
  message: "Check your email and password.",
} as const;
const confirm = {
  ok: false,
  code: "not_allowed",
  message: "Confirm your email, then return here and submit the same details again.",
} as const;

export function supabaseProvider(): AuthProvider {
  return {
    name: "supabase",
    async getSession() {
      const auth = await serverAuth(true);
      const token = (await auth.getSession()).data.session?.access_token;
      if (!token) return null;
      const { data, error } = await auth.getUser(token);
      if (error || !data.user) return null;
      const user = identity(data.user);
      const createdAt = passwordTime(token, data.user.id);
      return user && createdAt ? { user, createdAt } : null;
    },
    async signIn(email, password) {
      try {
        const auth = await serverAuth();
        const { data, error } = await auth.signInWithPassword({ email, password });
        if (error?.code === "email_not_confirmed") return confirm;
        if (error) return error.code === "invalid_credentials" ? rejected : unavailable;
        const user = identity(data.user);
        if (!user || !data.session || !passwordTime(data.session.access_token, data.user.id)) {
          await auth.signOut({ scope: "local" });
          return rejected;
        }
        return { ok: true, data: user };
      } catch {
        return unavailable;
      }
    },
    async signUp({ email, password, name, newMemberInvite = false }) {
      const existing = await this.signIn(email, password);
      if (!existing.ok && existing.code === "not_allowed") {
        const auth = await serverAuth();
        const sent = await auth.resend({
          type: "signup",
          email,
          options: { emailRedirectTo: appUrl() + "/login" },
        });
        return sent.error ? unavailable : confirm;
      }
      if (existing.ok || existing.code !== "invalid_credentials") return existing;
      try {
        const auth = await serverAuth();
        // Called only after first-admin or invitation validation. Public signup stays off.
        const { error } = await billieAdmin().auth.admin.createUser({
          email,
          password,
          email_confirm: newMemberInvite,
          user_metadata: { name },
        });
        if (error?.code === "weak_password")
          return { ok: false, code: "weak_password", message: "Use a stronger password." };
        if (error?.code === "email_exists" || error?.code === "user_already_exists")
          return { ok: false, code: "user_exists", message: "Use your existing password." };
        if (error) return unavailable;
        if (newMemberInvite) return this.signIn(email, password);
        const sent = await auth.resend({
          type: "signup",
          email,
          options: { emailRedirectTo: appUrl() + "/login" },
        });
        return sent.error ? unavailable : confirm;
      } catch {
        return unavailable;
      }
    },
    async signOut() {
      try {
        await (await serverAuth()).signOut({ scope: "local" });
      } finally {
        const jar = await cookies();
        for (const { name } of jar.getAll())
          if (/^billie-staff($|[.-])/.test(name)) jar.delete(name);
      }
    },
    async requestPasswordReset(email, redirectTo) {
      try {
        const auth = await serverAuth(false, true);
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo });
        return error ? unavailable : { ok: true, data: undefined };
      } catch {
        return unavailable;
      }
    },
    async resetPassword(token, password) {
      const invalid = {
        ok: false,
        code: "invalid_token",
        message: "Open a fresh link in the browser where you requested it.",
      } as const;
      try {
        const auth = await serverAuth(false, true);
        const { data, error } = await auth.exchangeCodeForSession(token);
        if (error || !data.session) return invalid;
        try {
          if (!("redirectType" in data) || data.redirectType !== "recovery") return invalid;
          const updated = await auth.updateUser({ password });
          if (updated.error)
            return {
              ok: false,
              code: "weak_password",
              message: "Request another link and choose a different, strong password.",
            };
          return { ok: true, data: undefined };
        } finally {
          await auth.signOut({ scope: "local" });
        }
      } catch {
        return unavailable;
      }
    },
  };
}
