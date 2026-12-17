import { NextResponse, type NextRequest } from "next/server";
import { requireActor } from "@/lib/auth/actor";
import { appUrl } from "@/lib/config";
import { finishOutlook } from "@/lib/email/outlook";
export async function GET(request: NextRequest) {
  const actor = await requireActor("settings.manage");
  let result = "failed";
  try {
    await finishOutlook(
      actor.id,
      request.cookies.get("__Host-billie-outlook")?.value || "",
      request.nextUrl.searchParams,
    );
    result = "connected";
  } catch {
    /* Never log OAuth codes or tokens. */
  }
  const res = NextResponse.redirect(appUrl() + "/settings?tab=connections&outlook=" + result, 303);
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set("__Host-billie-outlook", "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
