import type { AuthSession } from "./provider";

/** The claims Billie reads from a verified Supabase access token. */
export type SupabaseClaims =
  | {
      sub?: unknown;
      email?: unknown;
      user_metadata?: unknown;
      /** How and when this session was signed in to: [{ method, timestamp }] (seconds). */
      amr?: unknown;
    }
  | null
  | undefined;

/**
 * When this session was signed in to: the earliest `amr` timestamp. It's
 * per session and stays the same through token refreshes, unlike the
 * user's last_sign_in_at (which any later sign-in anywhere moves). Null if
 * the token doesn't say, which sessionAllowed() refuses.
 */
export function sessionStart(amr: unknown): Date | null {
  if (!Array.isArray(amr)) return null;
  const stamps = amr
    .map((e) => (e && typeof e === "object" ? (e as { timestamp?: unknown }).timestamp : null))
    .filter((t): t is number => typeof t === "number" && Number.isFinite(t) && t > 0);
  return stamps.length ? new Date(Math.min(...stamps) * 1000) : null;
}

/** A session from verified claims, or null when they don't name a person. */
export function sessionFromClaims(claims: SupabaseClaims): AuthSession | null {
  if (!claims) return null;
  const id = typeof claims.sub === "string" ? claims.sub : "";
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!id || !email) return null;
  const meta = claims.user_metadata;
  const name =
    meta && typeof meta === "object" && typeof (meta as { name?: unknown }).name === "string"
      ? (meta as { name: string }).name
      : "";
  return { user: { id, email, name }, createdAt: sessionStart(claims.amr) };
}
