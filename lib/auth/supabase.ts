import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabaseAnonKey, supabaseUrl } from "./config";
import { SESSION_ONLY_COOKIE, sessionCookieOptions } from "./session-only";
import { sessionFromClaims } from "./supabase-claims";
import { classify, type UpstreamError } from "./supabase-errors";
import type { AuthProvider, AuthResult, AuthUser } from "./provider";

/**
 * Supabase Auth (GoTrue), self-hosted on Umit's own VPS. Users, passwords
 * and sessions live in Supabase's own auth.users table, run by Supabase;
 * the session cookie it sets is httpOnly. The middleware (proxy.ts)
 * refreshes the session on every staff request; this client mostly reads
 * the cookies it wrote, so it's safe to build from a Server Component too
 * (where setting cookies is refused and silently skipped).
 */
async function serverClient(opts: { sessionOnly?: boolean } = {}) {
  const url = supabaseUrl();
  const key = supabaseAnonKey();
  if (!url) throw new Error("SUPABASE_URL is missing or isn't an https address.");
  if (!key) throw new Error("SUPABASE_ANON_KEY is missing.");
  const jar = await cookies();
  const sessionOnly = opts.sessionOnly ?? jar.has(SESSION_ONLY_COOKIE);
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list)
            jar.set(name, value, sessionCookieOptions(options, sessionOnly));
        } catch {
          // Called from a Server Component render, where cookies can't be
          // set: the middleware (proxy.ts) refreshes the session instead.
        }
      },
    },
  });
}

type SupabaseUser = {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
};

function toUser(u: SupabaseUser | null | undefined): AuthUser | null {
  if (!u?.id || !u.email) return null;
  const name = typeof u.user_metadata?.name === "string" ? u.user_metadata.name : "";
  return { id: u.id, email: u.email.toLowerCase(), name };
}

function fail<T>(error: UpstreamError): AuthResult<T> {
  return { ok: false, ...classify(error) };
}

export function supabaseProvider(): AuthProvider {
  return {
    name: "supabase",
    async getSession() {
      const supabase = await serverClient();
      // getClaims() checks the access token's signature (against the
      // project's keys, or by asking Supabase for older projects): never the
      // cookie's own say-so. The session start comes from the token's `amr`,
      // which is per session; see sessionFromClaims().
      const { data, error } = await supabase.auth.getClaims();
      if (error || !data?.claims) return null;
      return sessionFromClaims(data.claims);
    },
    async signIn(email, password, opts) {
      const remember = opts?.remember ?? true;
      const supabase = await serverClient({ sessionOnly: !remember });
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      const user = toUser(data?.user);
      if (!user) return fail(error);
      const jar = await cookies();
      if (remember) jar.delete(SESSION_ONLY_COOKIE);
      else
        jar.set(SESSION_ONLY_COOKIE, "1", {
          httpOnly: true,
          sameSite: "lax",
          secure: true,
          path: "/",
        });
      return { ok: true, data: user };
    },
    async signUp({ email, password, name }) {
      const supabase = await serverClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name } },
      });
      if (error) return fail(error);
      const user = toUser(data.user);
      if (user && data.session) return { ok: true, data: user };
      // Signed up but got no session back: email confirmation is still on
      // for this project (Billie expects it off, as Neon Auth's was).
      return {
        ok: false,
        code: "unavailable",
        message:
          "Email confirmation is still on for this Supabase project. Turn it off in Authentication → Providers → Email.",
      };
    },
    async signOut() {
      const supabase = await serverClient();
      await supabase.auth.signOut();
      (await cookies()).delete(SESSION_ONLY_COOKIE);
    },
    async requestPasswordReset(email, redirectTo) {
      const supabase = await serverClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      return error ? fail(error) : { ok: true, data: undefined };
    },
    async resetPassword(token, newPassword) {
      const supabase = await serverClient();
      // `token` is the token_hash from the reset email's link. Verifying it
      // opens a session (sets the cookie), then we change that session's password.
      const { error: verifyError } = await supabase.auth.verifyOtp({
        type: "recovery",
        token_hash: token,
      });
      if (verifyError) return fail(verifyError);
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      // Either way, don't leave the link's session behind: Billie sends
      // people to sign in with the new password (and the link is used up).
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      return error ? fail(error) : { ok: true, data: undefined };
    },
  };
}
