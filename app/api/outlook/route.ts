import { NextResponse } from "next/server";
import { requireActor } from "@/lib/auth/actor";
import { appUrl } from "@/lib/config";
import { disconnectOutlook, outlookSetup, startOutlook } from "@/lib/email/outlook";

export async function POST(request: Request) {
  if (!outlookSetup() || request.headers.get("origin") !== appUrl())
    return new Response(null, { status: 403 });
  const actor = await requireActor("settings.manage");
  const action = (await request.formData()).get("action");
  if (action === "disconnect") {
    await disconnectOutlook();
    const res = NextResponse.redirect(appUrl() + "/settings?tab=connections", 303);
    res.cookies.set("__Host-billie-outlook", "", {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return res;
  }
  if (action !== "connect") return new Response(null, { status: 400 });
  const { url, cookie } = startOutlook(actor.id);
  const res = NextResponse.redirect(url, 303);
  res.cookies.set("__Host-billie-outlook", cookie, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
