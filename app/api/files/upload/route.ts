import { NextResponse } from "next/server";
import { getActor } from "@/lib/auth/actor";
import { can } from "@/lib/authz";
import { assertOnBotOf, NotOnBotError } from "@/lib/auth/bots";
import { partSize, putPart } from "@/lib/storage";
import { readExactly, readTicket } from "@/lib/uploads";

export const dynamic = "force-dynamic";

/**
 * One part of a big file (an exhibitor manual) on its way to private R2
 * storage: PUT /api/files/upload?part=N with the bytes, and the ticket
 * startUploadAction gave (x-upload-ticket). Only the signed-in person who
 * started the upload, while they may still edit knowledge, and only parts of
 * exactly the size the ticket allows, sent with a Content-Length and read
 * only up to that size. Every part checks again that the person still works
 * on the bot the upload is for. registerUploadAction joins the parts.
 *
 * In parts rather than one request: the Worker reads a request into memory
 * whole, and a 50 MB file in one go could use up its 128 MB.
 */
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function PUT(request: Request) {
  const actor = await getActor();
  if (!actor) return refuse("Your session has ended. Sign in again.", 401);
  if (!can(actor, "knowledge.edit")) return refuse("You don't have access to do that.", 403);
  const ticket = readTicket(request.headers.get("x-upload-ticket") ?? "", actor.id);
  if (!ticket) return refuse("This upload has expired. Start it again.", 400);
  const n = Number(new URL(request.url).searchParams.get("part"));
  const expected = partSize(ticket.size, n);
  if (!expected) return refuse("That part isn't part of this upload.", 400);
  // Still allowed on this bot? Someone can be taken off it part way through.
  try {
    await assertOnBotOf(actor, "knowledge.edit", "kb", ticket.kbId);
  } catch (err) {
    if (err instanceof NotOnBotError) return refuse(err.message, 403);
    throw err;
  }
  // Say how big it is before sending it: a body with no length is never read.
  const length = request.headers.get("content-length");
  if (length === null) return refuse("Send the part with its size (Content-Length).", 411);
  if (!/^\d+$/.test(length) || Number(length) !== expected)
    return refuse("That part is the wrong size. Start again.", 400);
  const bytes = await readExactly(request, expected);
  if (typeof bytes === "string") return refuse("That part is the wrong size. Start again.", 400);
  try {
    return NextResponse.json(await putPart(ticket.key, ticket.uploadId, n, bytes));
  } catch (err) {
    console.error("upload part failed", err instanceof Error ? err.message : err);
    return refuse("That part didn't upload. Try again.", 502);
  }
}
