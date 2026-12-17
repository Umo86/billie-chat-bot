import "server-only";
import { managementFetch } from "./db/gateway";
import { createClient } from "@supabase/supabase-js";
import { DOCUMENT_BUCKET, requireBillieDB } from "./billiedb";

export function billieAdmin() {
  const { url, secret } = requireBillieDB();
  return createClient(url, secret, {
    global: { fetch: managementFetch },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}
export function documents() {
  return billieAdmin().storage.from(DOCUMENT_BUCKET);
}
