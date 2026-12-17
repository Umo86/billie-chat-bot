export const BILLIEDB_URL = "https://billiedb.umitbozdag.co.uk";
export const DOCUMENT_BUCKET = "billie-documents";
type Env = Record<string, string | undefined>;

export function billieDBSelected(env: Env = process.env) {
  return [
    "BILLIEDB_CONNECTION",
    "SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "SUPABASE_PUBLISHABLE_KEY",
  ].some((name) => env[name] !== undefined);
}

export function billieDBConfig(env: Env = process.env) {
  const key = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (
    env.SUPABASE_URL?.trim().replace(/\/$/, "") !== BILLIEDB_URL ||
    !key ||
    key.length < 20 ||
    key.startsWith("sb_secret_")
  )
    return null;
  return { url: BILLIEDB_URL, key };
}

export function requireBillieDB(env: Env = process.env) {
  const config = billieDBConfig(env);
  const secret = env.SUPABASE_SECRET_KEY?.trim();
  if (!config || !secret || secret === config.key || !env.BILLIEDB_CONNECTION)
    throw new Error("Missing or invalid BillieDB configuration");
  if (env.TEST_DATABASE_URL || env.E2E_DATABASE_URL || env.NODE_ENV === "test")
    throw new Error("Private database access is disabled in tests");
  return { ...config, secret };
}
