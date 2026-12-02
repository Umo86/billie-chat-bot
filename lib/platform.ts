/**
 * Where Billie is running (docs/cloudflare.md). The same code runs on Vercel
 * (Node.js) and on Cloudflare Workers (workerd) during the move, so the few
 * things that differ ask here: the database connection, file storage, how
 * long work may run after a response, and how web pages are fetched.
 */

/** True inside Cloudflare's Workers runtime (workerd), including `wrangler dev`. */
export function onCloudflare(): boolean {
  return (
    typeof navigator !== "undefined" &&
    (navigator as { userAgent?: string }).userAgent === "Cloudflare-Workers"
  );
}

/** A live deployment: Vercel production, or APP_ENV=production on Cloudflare. */
export function isProduction(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL_ENV === "production" || env.APP_ENV === "production";
}

type Bindings = {
  /** Hyperdrive in front of Postgres (wrangler.jsonc). */
  HYPERDRIVE?: { connectionString: string };
  /** The R2 bucket for uploaded files. */
  FILES?: R2BucketLike;
  /** The queue that starts long jobs straight away (a consumer has 15 minutes). */
  JOBS?: { send(body: unknown): Promise<unknown> };
  /** This Worker itself, for the middleware to ask the app things without leaving Cloudflare. */
  WORKER_SELF_REFERENCE?: { fetch(request: Request): Promise<Response> };
};

/** This request's Cloudflare bindings, or null when not on Cloudflare (or outside a request). */
export function cloudflareBindings(): Bindings | null {
  if (!onCloudflare()) return null;
  try {
    return cloudflareContext().env;
  } catch {
    return null;
  }
}

/** The few R2 methods Billie uses (keeps @cloudflare/workers-types out of the app's types). */
export type R2BucketLike = {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  head(key: string): Promise<{ size: number } | null>;
  delete(key: string): Promise<void>;
};

/**
 * This request's Cloudflare bindings and execution context. The Workers build
 * (@opennextjs/cloudflare) keeps them for each request under this symbol, the
 * same place its getCloudflareContext() reads, so nothing Cloudflare-only is
 * imported here and the Vercel build stays as it was.
 */
export function cloudflareContext(): { env: Bindings; ctx: object } {
  const store = (globalThis as Record<symbol, unknown>)[Symbol.for("__cloudflare-context__")] as
    { env: Bindings; ctx: object } | undefined;
  if (!store?.ctx) throw new Error("Not inside a Cloudflare request.");
  return store;
}
