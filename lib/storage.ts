import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { blobConfigured } from "@/lib/config";
import { cloudflareContext, onCloudflare, type R2BucketLike } from "@/lib/platform";

/**
 * Where uploaded files live:
 * - Cloudflare R2 (the FILES bucket binding) when running on Cloudflare;
 * - Vercel Blob (private) when BLOB_READ_WRITE_TOKEN is set on Vercel;
 * - otherwise a local folder (development and tests only; refused on Vercel
 *   and Cloudflare, whose disks don't persist).
 * Keys are "r2:<pathname>", "blob:<pathname>" or "local:<relative path>", so
 * the database records where each file is. Files are copied from Vercel Blob
 * to R2 with the same pathnames at the switch-over, so on Cloudflare a
 * "blob:" key is read from R2.
 */
function localRoot(): string {
  return path.join(process.cwd(), ".uploads");
}

export type StorageBackend = "r2" | "vercel-blob" | "local" | "none";

/** The R2 bucket for this request, or null when not on Cloudflare or not bound. */
export function r2Bucket(): R2BucketLike | null {
  if (!onCloudflare()) return null;
  try {
    return cloudflareContext().env.FILES ?? null;
  } catch {
    return null;
  }
}

export function storageBackend(): StorageBackend {
  if (onCloudflare()) return r2Bucket() ? "r2" : "none";
  if (blobConfigured()) return "vercel-blob";
  return process.env.VERCEL ? "none" : "local";
}

/** The content types Billie accepts for uploads straight from the browser. */
export const UPLOAD_CONTENT_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
  "text/markdown",
  "text/html",
];

export function safeName(name: string): string {
  const base = path
    .basename(name)
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-");
  return base.replace(/^-+|-+$/g, "").slice(-120) || "file";
}

/** A fresh, unguessable pathname for an uploaded file. */
export function newUploadPathname(name: string): string {
  return `sources/${randomUUID()}/${safeName(name)}`;
}

function bucketOrThrow(): R2BucketLike {
  const bucket = r2Bucket();
  if (!bucket) throw new Error("File storage isn't set up: bind the R2 bucket as FILES.");
  return bucket;
}

export async function putFile(name: string, bytes: Buffer, contentType: string): Promise<string> {
  const pathname = newUploadPathname(name);
  const backend = storageBackend();
  if (backend === "r2") {
    await bucketOrThrow().put(pathname, bytes, { httpMetadata: { contentType } });
    return `r2:${pathname}`;
  }
  if (backend === "vercel-blob") {
    const { put } = await import("@vercel/blob");
    await put(pathname, bytes, { access: "private", contentType, addRandomSuffix: false });
    return `blob:${pathname}`;
  }
  if (backend === "local") {
    const file = path.join(localRoot(), pathname);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
    return `local:${pathname}`;
  }
  throw new Error(
    onCloudflare()
      ? "File storage isn't set up: bind the R2 bucket as FILES."
      : "File storage isn't set up: add Vercel Blob to the project (BLOB_READ_WRITE_TOKEN).",
  );
}

function localPath(key: string): string {
  const root = localRoot();
  const rel = key.slice("local:".length);
  const file = path.resolve(root, rel);
  if (!file.startsWith(root + path.sep)) throw new Error("Invalid file key");
  return file;
}

/** The R2 pathname for a key: "r2:" always, and "blob:" on Cloudflare (copied across). */
function r2PathnameOf(key: string): string | null {
  if (key.startsWith("r2:")) return key.slice("r2:".length);
  if (key.startsWith("blob:") && onCloudflare()) return key.slice("blob:".length);
  return null;
}

export async function readStoredFile(key: string): Promise<Buffer> {
  const r2Path = r2PathnameOf(key);
  if (r2Path !== null) {
    const obj = await bucketOrThrow().get(r2Path);
    if (!obj) throw new Error("File not found in storage");
    return Buffer.from(await obj.arrayBuffer());
  }
  if (key.startsWith("blob:")) {
    const { get } = await import("@vercel/blob");
    const res = await get(key.slice("blob:".length), { access: "private" });
    if (!res || res.statusCode !== 200) throw new Error("File not found in storage");
    return Buffer.from(await new Response(res.stream).arrayBuffer());
  }
  if (key.startsWith("local:")) return readFile(localPath(key));
  throw new Error("Unknown file key");
}

export async function deleteStoredFile(key: string | null | undefined): Promise<void> {
  if (!key) return;
  try {
    const r2Path = r2PathnameOf(key);
    if (r2Path !== null) {
      await bucketOrThrow().delete(r2Path);
    } else if (key.startsWith("blob:")) {
      const { del } = await import("@vercel/blob");
      await del(key.slice("blob:".length));
    } else if (key.startsWith("local:")) {
      await rm(localPath(key), { force: true });
    }
  } catch (err) {
    console.warn("file not deleted", err instanceof Error ? err.message : err);
  }
}

/** Uploads made straight from the browser land under this prefix. */
export const CLIENT_UPLOAD_PREFIX = "sources/";

/** Size of a file the browser says it uploaded (R2 or Vercel Blob), or null if it isn't there. */
export async function storedBlobSize(pathname: string): Promise<number | null> {
  const bucket = r2Bucket();
  if (bucket) {
    try {
      return (await bucket.head(pathname))?.size ?? null;
    } catch {
      return null;
    }
  }
  if (onCloudflare() || !blobConfigured()) return null;
  try {
    const { head } = await import("@vercel/blob");
    const info = await head(pathname);
    return info.pathname === pathname ? info.size : null;
  } catch {
    return null;
  }
}
