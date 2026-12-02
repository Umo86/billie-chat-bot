import { timingSafeEqual } from "node:crypto";
import { internalMark } from "@/lib/chat/frame-mark";

export const dynamic = "force-dynamic";

/** The same bot address shape proxy.ts accepts for /embed/<bot>. */
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

/**
 * A bot's frame-ancestors, for proxy.ts on Cloudflare. There the middleware
 * can't reach the database itself (its bundle has no Workers Postgres
 * driver), so it asks the app through the Worker's own binding, with
 * internalMark(). Anyone else gets a plain 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const given = Buffer.from(request.headers.get("x-billie-internal") ?? "");
  const expected = Buffer.from(internalMark());
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return new Response("Not found", { status: 404 });
  const { slug } = await params;
  if (!SLUG.test(slug)) return Response.json({ ancestors: "'self'" });
  const { frameAncestorsFor } = await import("@/lib/chat/frame-policy");
  return Response.json(
    { ancestors: await frameAncestorsFor(slug) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
