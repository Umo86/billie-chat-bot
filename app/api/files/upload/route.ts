import { NextResponse } from "next/server";
import { getActor } from "@/lib/auth/actor";
import { can } from "@/lib/authz";
import { partSize, putPart } from "@/lib/storage";
import { readTicket } from "@/lib/uploads";

export const dynamic = "force-dynamic";

/**
 * One part of a big file (an exhibitor manual) on its way to private R2
 * storage: PUT /api/files/upload?part=N with the bytes, and the ticket
 * startUploadAction gave (x-upload-ticket). Only the signed-in person who
 * started the upload, while they may still edit knowledge, and only parts of
 * exactly the size the ticket allows. registerUploadAction joins the parts.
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
  const declared = Number(request.headers.get("content-length") ?? expected);
  if (declared !== expected) return refuse("That part is the wrong size. Start again.", 400);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength !== expected)
    return refuse("That part is the wrong size. Start again.", 400);
  try {
    return NextResponse.json(await putPart(ticket.key, ticket.uploadId, n, bytes));
  } catch (err) {
    console.error("upload part failed", err instanceof Error ? err.message : err);
    return refuse("That part didn't upload. Try again.", 502);
  }
}
