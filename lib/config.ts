/**
 * Configuration read from the environment. No secrets are returned from
 * here; modules that need a key read it themselves, server-side only.
 */
import { billieDBSelected } from "./billiedb";
type Env = Record<string, string | undefined>;

/** Product name in the app and emails (config, never hard-coded). */
export const brandName = process.env.NEXT_PUBLIC_BRAND_NAME ?? "Billie - Event Chat Bot";

export function manualMode(env: Env = process.env) {
  return aiProvider(env) !== "fake" || env.BILLIE_ANSWER_MODE === "manual";
}

/** The app's public address, for embed code, links and QR codes. */
export function appUrl(env: Env = process.env): string {
  const explicit = env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL ?? env.VERCEL_BRANCH_URL ?? env.VERCEL_URL;
  if (vercel) return `https://${vercel.replace(/\/$/, "")}`;
  return `http://localhost:${env.PORT ?? "3000"}`;
}

export type AiProviderName = "openai" | "anthropic" | "fake" | "none";

/**
 * Claude via the Anthropic API when ANTHROPIC_API_KEY is set. AI_PROVIDER=fake
 * (tests, demos) uses a deterministic stand-in that never calls out; it is
 * refused on Vercel production so a live bot can never answer from it.
 */
export function aiProvider(env: Env = process.env): AiProviderName {
  if (env.AI_PROVIDER === "fake" && env.VERCEL_ENV !== "production") return "fake";
  if (env.OPENAI_API_KEY?.trim() || env.AI_PROVIDER?.trim() === "openai") return "openai";
  // Never forward a misplaced OpenAI credential to Anthropic.
  if (env.ANTHROPIC_API_KEY?.trim().startsWith("sk-ant-")) return "anthropic";
  return "none";
}

export type EmbeddingsProviderName = "voyage" | "fake" | "none";

/** Meaning search via Voyage AI when VOYAGE_API_KEY is set; keyword search works without it. */
export function embeddingsProvider(env: Env = process.env): EmbeddingsProviderName {
  if (env.EMBEDDINGS_PROVIDER === "fake" && env.VERCEL_ENV !== "production") return "fake";
  if (env.VOYAGE_API_KEY?.trim()) return "voyage";
  return "none";
}

export function emailConfigured(env: Env = process.env): boolean {
  return Boolean(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim());
}

/**
 * The company's Microsoft 365 connection (one app registration for every
 * event mailbox). Which mailboxes Billie reads is set per bot, by admins.
 */
export function microsoftConfigured(env: Env = process.env): boolean {
  return Boolean(
    env.MS_TENANT_ID?.trim() && env.MS_CLIENT_ID?.trim() && env.MS_CLIENT_SECRET?.trim(),
  );
}

export function whatsappConfigured(env: Env = process.env): boolean {
  return Boolean(
    env.WHATSAPP_TOKEN?.trim() &&
    env.WHATSAPP_PHONE_NUMBER_ID?.trim() &&
    env.WHATSAPP_APP_SECRET?.trim() &&
    env.WHATSAPP_VERIFY_TOKEN?.trim(),
  );
}

export function teamsConfigured(env: Env = process.env): boolean {
  return Boolean(env.TEAMS_WEBHOOK_URL?.trim());
}

export function blobConfigured(env: Env = process.env): boolean {
  return !env.VERCEL && !billieDBSelected(env) && Boolean(env.BLOB_READ_WRITE_TOKEN?.trim());
}
