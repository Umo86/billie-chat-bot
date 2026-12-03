/**
 * "Remember me" unticked on Supabase: this browser-session cookie marks the
 * sign-in as not remembered, so every place that writes Supabase's session
 * cookies (lib/auth/supabase.ts, proxy.ts) writes them without an expiry and
 * they end when the browser closes. Pure: imported by the middleware too.
 */
export const SESSION_ONLY_COOKIE = "billie_session_only";

type CookieOptions = { maxAge?: number; expires?: Date; [key: string]: unknown };

/** The cookie options to use: as given, or with no expiry when session-only. */
export function sessionCookieOptions<T extends CookieOptions>(options: T, sessionOnly: boolean): T {
  if (!sessionOnly) return options;
  const rest = { ...options };
  delete rest.maxAge;
  delete rest.expires;
  return rest;
}
