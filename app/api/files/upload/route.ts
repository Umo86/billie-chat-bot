import { NextResponse } from "next/server";
import { getActor } from "@/lib/auth/actor";
import { can } from "@/lib/authz";
import { CLOUDFLARE_MAX_FILE_BYTES as MAX_FILE_BYTES } from "@/lib/knowledge/files";
import { newUploadPathname, r2Bucket, UPLOAD_CONTENT_TYPES } from "@/lib/storage";

export const dynamic = "force-dynamic";

const MB = Math.round(MAX_FILE_BYTES / 1024 / 1024);

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/**
 * Large files (an exhibitor manual) on Cloudflare: the browser PUTs the raw
 * file here and it goes into the R2 bucket. Only signed-in people who may
 * edit knowledge can upload, only the file types Billie reads, and never
 * more than MAX_FILE_BYTES. The browser then records the file with
 * registerUploadAction, which checks it really is in the bucket.
 */
export async function PUT(request: Request) {
  const bucket = r2Bucket();
  if (!bucket)
    return refuse("File storage isn't set up. Ask a super admin to bind the R2 bucket.", 400);

  const actor = await getActor();
  if (!actor) return refuse("You're signed out. Sign in and try again.", 401);
  if (!can(actor, "knowledge.edit")) return refuse("You can't add files to knowledge.", 403);

  const url = new URL(request.url);
  const name = url.searchParams.get("name")?.trim() ?? "";
  const type = (url.searchParams.get("type") ?? "").split(";")[0].trim().toLowerCase();
  if (!name || name.length > 255) return refuse("The file needs a name.", 400);
  if (!UPLOAD_CONTENT_TYPES.includes(type))
    return refuse("Billie reads PDF, Word (.docx), Excel (.xlsx), CSV and text files.", 415);

  const tooBig = `The file is over ${MB} MB. Split it or paste the text instead.`;
  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0)
    return refuse("The upload had no size. Try again.", 411);
  if (length > MAX_FILE_BYTES) return refuse(tooBig, 413);
  if (!request.body) return refuse("The upload was empty. Try again.", 400);

  // Read into one buffer of the declared size, refusing anything longer.
  const bytes = new Uint8Array(length);
  let got = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.byteLength > length) {
      await reader.cancel().catch(() => undefined);
      const over = got + value.byteLength > MAX_FILE_BYTES;
      return refuse(over ? tooBig : "The upload was bigger than it said. Try again.", 413);
    }
    bytes.set(value, got);
    got += value.byteLength;
  }
  if (got !== length) return refuse("The upload stopped part way. Try again.", 400);

  const pathname = newUploadPathname(name);
  await bucket.put(pathname, bytes, { httpMetadata: { contentType: type } });
  return NextResponse.json({ pathname });
}
