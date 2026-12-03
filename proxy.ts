import { NextResponse, type NextRequest } from "next/server";
import { SESSION_ONLY_COOKIE, sessionCookieOptions } from "@/lib/auth/session-only";
import { authMode, authProblem } from "@/lib/auth/config";
import { cspWithAncestors } from "@/lib/csp";
import { frameMark } from "@/lib/chat/frame-mark";

/**
 * Runs before two kinds of page:
 *
 * - Staff pages: the sign-in provider (Supabase Auth, or Neon Auth's
 *   middleware) checks the session and refreshes its cookies. The pages then decide what
 *   the person may do (lib/auth/actor.ts), so this step is a convenience,
 *   never the lock: when sign-in isn't fully set up or the provider fails, the
 *   request goes on and the page shows what's wrong instead of an error.
 * - The chat frame (/embed/<bot>): its Content-Security-Policy says which
 *   websites may show it (frame-ancestors), from the bot's allowed websites.
 */
const STAFF_PAGE = /^\/(?:$|bots|knowledge|inbox|requests|emails|try|reports|settings)(?:\/|$)/;
const EMBED = /^\/embed\/([a-z0-9][a-z0-9-]{0,62})\/?$/;
const NOT_FOUND = () =>
  new NextResponse("Not found", {
    status: 404,
    headers: { "Content-Security-Policy": cspWithAncestors("'none'") },
  });

type Middleware = (request: NextRequest) => Promise<NextResponse>;
let neonMiddleware: Middleware | undefined;

async function supabaseSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  try {
    const { createServerClient } = await import("@supabase/ssr");
    const { supabaseAnonKey, supabaseUrl } = await import("@/lib/auth/config");
    const url = supabaseUrl();
    const key = supabaseAnonKey();
    if (!url || !key) return NextResponse.next();
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list) {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          const sessionOnly = request.cookies.has(SESSION_ONLY_COOKIE);
          for (const { name, value, options } of list)
            response.cookies.set(name, value, sessionCookieOptions(options, sessionOnly));
        },
      },
    });
    // Refreshes the access token if it has gone stale (writing the new
    // cookies into the response above) and checks its signature.
    await supabase.auth.getClaims();
  } catch (err) {
    console.error("session refresh failed", describe(err));
    return NextResponse.next();
  }
  return response;
}

async function staffSession(request: NextRequest): Promise<NextResponse> {
  const mode = authMode();
  // Not set up yet (e.g. a secret missing): the sign-in pages say what to add.
  if (mode === "none" || mode === "local" || authProblem()) return NextResponse.next();
  if (mode === "supabase") return supabaseSession(request);
  let response: NextResponse;
  try {
    if (!neonMiddleware) {
      const { neonAuth } = await import("@/lib/auth/neon");
      neonMiddleware = neonAuth().middleware({ loginUrl: "/login" });
    }
    response = await neonMiddleware(request);
  } catch (err) {
    console.error("session refresh failed", err instanceof Error ? err.message : err);
    return NextResponse.next();
  }
  // A form posted after the session ended gets the action's own "sign in
  // again" message, not a redirect it can't follow.
  if (response.headers.get("location") && request.headers.get("next-action"))
    return NextResponse.next();
  return response;
}

/** An error with its cause (a failed query hides the real reason there). */
function describe(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause instanceof Error ? ` (${err.cause.message})` : "";
  return err.message + cause;
}

/**
 * The bot's frame-ancestors. On Cloudflare the middleware's bundle has no
 * Workers Postgres driver, so it asks the app itself through the Worker's
 * own binding (never leaving Cloudflare); on Vercel it reads the database.
 */
async function frameAncestors(request: NextRequest, slug: string): Promise<string> {
  const { cloudflareBindings, onCloudflare } = await import("@/lib/platform");
  if (onCloudflare()) {
    const self = cloudflareBindings()?.WORKER_SELF_REFERENCE;
    if (!self) throw new Error("the WORKER_SELF_REFERENCE binding is missing");
    const { internalMark } = await import("@/lib/chat/frame-mark");
    const res = await self.fetch(
      new Request(new URL(`/api/internal/frame-policy/${slug}`, request.nextUrl.origin), {
        headers: { "x-billie-internal": internalMark() },
      }),
    );
    if (!res.ok) throw new Error(`frame policy answered ${res.status}`);
    const { ancestors } = (await res.json()) as { ancestors?: unknown };
    if (typeof ancestors !== "string") throw new Error("frame policy answered without one");
    return ancestors;
  }
  const { frameAncestorsFor } = await import("@/lib/chat/frame-policy");
  return frameAncestorsFor(slug);
}

const policies = new Map<string, { csp: string; at: number }>();
const POLICY_TTL_MS = 30_000;

async function chatFrame(request: NextRequest, slug: string): Promise<NextResponse> {
  let hit = policies.get(slug);
  if (!hit || Date.now() - hit.at > POLICY_TTL_MS) {
    let ancestors = "'self'";
    try {
      ancestors = await frameAncestors(request, slug);
    } catch (err) {
      console.error("frame policy unavailable", describe(err));
    }
    hit = { csp: cspWithAncestors(ancestors), at: Date.now() };
    if (policies.size > 500) policies.clear();
    policies.set(slug, hit);
  }
  // Tells the page the policy was set; a request that skipped this check gets a 404 there.
  const forwarded = new Headers(request.headers);
  forwarded.set("x-billie-frame", frameMark());
  const response = NextResponse.next({ request: { headers: forwarded } });
  response.headers.set("Content-Security-Policy", hit.csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=()",
  );
  return response;
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Every chat-frame address gets a policy. Only the plain form is served:
  // an encoded one (/embed/uk%63w) would reach the same bot without it.
  if (path.startsWith("/embed/") || path === "/embed") {
    const embed = EMBED.exec(path);
    return embed ? chatFrame(request, embed[1]) : NOT_FOUND();
  }
  if (STAFF_PAGE.test(path)) return staffSession(request);
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/bots/:path*",
    "/knowledge/:path*",
    "/inbox/:path*",
    "/requests/:path*",
    "/emails/:path*",
    "/try/:path*",
    "/reports/:path*",
    "/settings/:path*",
    "/embed",
    "/embed/:path*",
  ],
};
