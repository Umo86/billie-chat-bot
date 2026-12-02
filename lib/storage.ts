import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { cloudflare } from "@/lib/cloudflare";
import { isDeployed } from "@/lib/env";

/**
 * Where uploaded files live: Cloudflare R2 (the FILES binding, bucket
 * billie-files in the EU jurisdiction, private) on the Worker, otherwise a
 * local folder (`next dev`, `next start` and tests; never on a deployment,
 * whose disk doesn't persist). Keys say where each file is:
 *
 * - "r2:<key>": in R2.
 * - "blob:<pathname>": uploaded to Vercel Blob before the move. They're read
 *   from R2 under the same pathname once copied across
 *   (scripts/copy-blob-to-r2.ts, docs/cloudflare.md), so no row changes.
 * - "local:<relative path>": the local folder.
 *
 * Nothing in R2 is public: files are only read here, on the server.
 */
const LOCAL_ROOT = path.join(process.cwd(), ".uploads");

export type StorageBackend = "r2" | "local" | "none";

function bucket(): R2Bucket | null {
  return cloudflare()?.env.FILES ?? null;
}

export function storageBackend(): StorageBackend {
  if (bucket()) return "r2";
  return isDeployed() ? "none" : "local";
}

export function safeName(name: string): string {
  const base = path
    .basename(name)
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-");
  return base.replace(/^-+|-+$/g, "").slice(-120) || "file";
}

/** A new, unguessable place for an uploaded file. */
export function newFileKey(name: string): string {
  return `sources/${randomUUID()}/${safeName(name)}`;
}

const NOT_SET_UP =
  "File storage isn't set up: the Worker needs its FILES binding (R2 bucket billie-files).";

function needBucket(): R2Bucket {
  const b = bucket();
  if (!b) throw new Error(NOT_SET_UP);
  return b;
}

export async function putFile(name: string, bytes: Buffer, contentType: string): Promise<string> {
  const pathname = newFileKey(name);
  const backend = storageBackend();
  if (backend === "r2") {
    await needBucket().put(pathname, bytes, { httpMetadata: { contentType } });
    return `r2:${pathname}`;
  }
  if (backend === "local") {
    const file = path.join(LOCAL_ROOT, pathname);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
    return `local:${pathname}`;
  }
  throw new Error(NOT_SET_UP);
}

function localPath(key: string): string {
  const rel = key.slice("local:".length);
  const file = path.resolve(LOCAL_ROOT, rel);
  if (!file.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid file key");
  return file;
}

/** The R2 object key for a stored file key, or null when it isn't in R2. */
export function r2Key(key: string): string | null {
  for (const prefix of ["r2:", "blob:"]) {
    if (key.startsWith(prefix)) {
      const k = key.slice(prefix.length);
      return k && !k.split("/").includes("..") ? k : null;
    }
  }
  return null;
}

export async function readStoredFile(key: string): Promise<Buffer> {
  const remote = r2Key(key);
  if (remote) {
    const object = await needBucket().get(remote);
    if (!object) throw new Error("File not found in storage");
    return Buffer.from(await object.arrayBuffer());
  }
  if (key.startsWith("local:")) return readFile(localPath(key));
  throw new Error("Unknown file key");
}

export async function deleteStoredFile(key: string | null | undefined): Promise<void> {
  if (!key) return;
  try {
    const remote = r2Key(key);
    if (remote) await needBucket().delete(remote);
    else if (key.startsWith("local:")) await rm(localPath(key), { force: true });
  } catch (err) {
    console.warn("file not deleted", err instanceof Error ? err.message : err);
  }
}

// ── Large files, in parts ──────────────────────────────────────────────────
// A request to the Worker is read into memory whole before Next.js sees it,
// so a 50 MB file in one request could use up the Worker's 128 MB. Big files
// go up in parts of PART_BYTES instead (R2 multipart upload), each its own
// signed-in request (app/api/files/upload/route.ts).

/** R2 needs every part but the last to be at least 5 MiB, and the same size. */
export const PART_BYTES = 8 * 1024 * 1024;

export function partCount(size: number): number {
  return Math.max(1, Math.ceil(size / PART_BYTES));
}

/** How many bytes part n (from 1) of a file of `size` bytes must have. */
export function partSize(size: number, n: number): number {
  const count = partCount(size);
  if (!Number.isInteger(n) || n < 1 || n > count) return 0;
  return n < count ? PART_BYTES : size - PART_BYTES * (count - 1);
}

export async function startMultipart(
  key: string,
  contentType: string,
): Promise<{ uploadId: string }> {
  const upload = await needBucket().createMultipartUpload(key, { httpMetadata: { contentType } });
  return { uploadId: upload.uploadId };
}

export async function putPart(
  key: string,
  uploadId: string,
  n: number,
  bytes: ArrayBuffer,
): Promise<{ partNumber: number; etag: string }> {
  const part = await needBucket().resumeMultipartUpload(key, uploadId).uploadPart(n, bytes);
  return { partNumber: part.partNumber, etag: part.etag };
}

/** Joins the parts; the stored file's size, which the caller checks. */
export async function finishMultipart(
  key: string,
  uploadId: string,
  parts: { partNumber: number; etag: string }[],
): Promise<number> {
  const b = needBucket();
  await b.resumeMultipartUpload(key, uploadId).complete(parts);
  const head = await b.head(key);
  if (!head) throw new Error("File not found in storage");
  return head.size;
}

export async function abortMultipart(key: string, uploadId: string): Promise<void> {
  try {
    await needBucket().resumeMultipartUpload(key, uploadId).abort();
  } catch (err) {
    // R2 also drops unfinished uploads by itself after 7 days.
    console.warn("upload not aborted", err instanceof Error ? err.message : err);
  }
}
