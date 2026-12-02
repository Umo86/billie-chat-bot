import type { AuthFailureCode } from "./provider";

/** Supabase Auth's (GoTrue) error shapes, mapped to Billie's few cases (kept apart from the SDK so it's testable). */
export type UpstreamError = { message?: string; status?: number; code?: string } | null | undefined;

/** Turns a Supabase Auth error into one of ours. The message is never shown as-is. */
export function classify(error: UpstreamError): { code: AuthFailureCode; message: string } {
  const code = String(error?.code ?? "").toLowerCase();
  const message = String(error?.message ?? "");
  const status = Number(error?.status ?? 0);
  if (code === "invalid_credentials")
    return { code: "invalid_credentials", message: "That email and password don't match." };
  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    code === "identity_already_exists"
  )
    return { code: "user_exists", message: "There is already a sign-in for this email." };
  if (code === "weak_password")
    return { code: "weak_password", message: "Choose a longer password (at least 10 characters)." };
  if (code === "same_password")
    return {
      code: "weak_password",
      message: "Choose a password you haven't used here before. Ask for a new link to try again.",
    };
  if (
    code === "bad_jwt" ||
    code === "session_not_found" ||
    code === "session_expired" ||
    code === "otp_expired" ||
    code === "flow_state_not_found" ||
    code === "flow_state_expired" ||
    code === "refresh_token_not_found" ||
    code === "refresh_token_already_used"
  )
    return { code: "invalid_token", message: "This link has expired. Ask for a new one." };
  if (
    code === "signup_disabled" ||
    code === "email_provider_disabled" ||
    code === "email_address_not_authorized" ||
    code === "user_banned"
  )
    return {
      code: "not_allowed",
      message: "Billie is invite-only. Ask a super admin to invite you.",
    };
  if (code === "email_not_confirmed")
    return {
      code: "unavailable",
      message: "Email confirmation is still turned on for this project.",
    };
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || status === 429)
    return {
      code: "unavailable",
      message: "Too many attempts. Wait a few minutes, then try again.",
    };
  if (status === 502 || status === 503 || status === 504 || /network|fetch failed/i.test(message))
    return {
      code: "unavailable",
      message: "Sign-in is unavailable just now. Try again in a minute.",
    };
  return { code: "unknown", message: "Sign-in didn't work. Try again." };
}
