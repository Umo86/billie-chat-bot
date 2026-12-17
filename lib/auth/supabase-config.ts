export { billieDBConfig as supabaseConfig } from "../billiedb";

// Only call after Supabase has verified this exact JWT with getUser(token).
// Refresh changes iat, but the password authentication time stays fixed.
export function passwordTime(jwt: string, id: string): Date | null {
  try {
    const claims = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
    if (claims.sub !== id || claims.role !== "authenticated") return null;
    const event = claims.amr?.find((a: { method: string }) => a.method === "password");
    if (!Number.isSafeInteger(event?.timestamp) || event.timestamp <= 0) return null;
    return new Date(event.timestamp * 1000);
  } catch {
    return null;
  }
}
