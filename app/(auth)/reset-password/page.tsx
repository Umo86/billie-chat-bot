import type { Metadata } from "next";
import { LinkProblem, ResetForm } from "@/components/auth/auth-card";
import { resetPassword } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Choose a new password" };
export const dynamic = "force-dynamic";

/**
 * The reset email links here with ?token=… (Neon Auth) or ?token_hash=…
 * (Supabase Auth's own param name; its template is set to send people here
 * with &type=recovery, which we don't need to check — only a genuine
 * recovery token verifies as one). Either way, or ?error=…, when the link
 * has expired.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const token = params.token ?? params.token_hash;
  const error = params.error;
  if (!token || error || !/^[\w.~-]{8,512}$/.test(token))
    return (
      <LinkProblem message="This link has expired. Ask for a new one from the sign-in page." />
    );
  return <ResetForm action={resetPassword} token={token} />;
}
