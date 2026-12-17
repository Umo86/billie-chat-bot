import "server-only";
import { billieDBSelected } from "./billiedb";
import { documents } from "./supabase-admin";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { blobConfigured } from "@/lib/config";

/**
 * Dedicated deployments use only private Supabase objects. Local and Blob
 * keys are confined to environments where BillieDB is not selected.
 */
const LOCAL_ROOT = path.join(process.cwd(), ".uploads");

export function storageBackend(): "vercel-blob" | "local" | "none" | "supabase" {
  if (billieDBSelected()) return "supabase";
  if (blobConfigured()) return "vercel-blob";
  return process.env.VERCEL ? "none" : "local";
}

export function safeName(name: string): string {
  const base = path
    .basename(name)
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-");
  return (
    base
      .replace(/\.{2,}/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(-120) || "file"
  );
}

export async function putFile(name: string, bytes: Buffer, contentType: string): Promise<string> {
  const pathname = `sources/${randomUUID()}/${safeName(name)}`;
  const backend = storageBackend();
  if (backend === "supabase") {
    const { error } = await documents().upload(pathname, bytes, { contentType, upsert: false });
    if (error) throw new Error("Private upload failed");
    return "supabase:" + pathname;
  }
  if (backend === "vercel-blob") {
    const { put } = await import("@vercel/blob");
    await put(pathname, bytes, { access: "private", contentType, addRandomSuffix: false });
    return `blob:${pathname}`;
  }
  if (backend === "local") {
    const file = path.join(LOCAL_ROOT, pathname);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
    return `local:${pathname}`;
  }
  throw new Error(
    "File storage isn't set up: add Vercel Blob to the project (BLOB_READ_WRITE_TOKEN).",
  );
}

function localPath(key: string): string {
  const rel = key.slice("local:".length);
  const file = path.resolve(LOCAL_ROOT, rel);
  if (!file.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid file key");
  return file;
}

function privatePath(key: string) {
  if (!/^supabase:sources\/[\w./-]+$/.test(key) || key.includes(".."))
    throw new Error("Invalid private file key");
  return key.slice(9);
}
export async function readStoredFile(key: string): Promise<Buffer> {
  if (billieDBSelected()) {
    const { data, error } = await documents().download(privatePath(key));
    if (error) throw new Error("Private download failed");
    return Buffer.from(await data.arrayBuffer());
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
  if (billieDBSelected()) {
    const { error } = await documents().remove([privatePath(key)]);
    if (error) throw new Error("Private deletion failed");
    return;
  }
  try {
    if (key.startsWith("blob:")) {
      const { del } = await import("@vercel/blob");
      await del(key.slice("blob:".length));
    } else if (key.startsWith("local:")) {
      await rm(localPath(key), { force: true });
    }
  } catch (err) {
    console.warn("file not deleted", err instanceof Error ? err.message : err);
  }
}

/** Blob uploads made straight from the browser land under this prefix. */
export const CLIENT_UPLOAD_PREFIX = "sources/";

/** Size of a file the browser says it uploaded, or null if it isn't there. */
export async function storedBlobSize(pathname: string): Promise<number | null> {
  if (billieDBSelected()) {
    const { data, error } = await documents().info(pathname);
    return error ? null : Number(data.size ?? data.metadata?.size);
  }
  if (!blobConfigured()) return null;
  try {
    const { head } = await import("@vercel/blob");
    const info = await head(pathname);
    return info.pathname === pathname ? info.size : null;
  } catch {
    return null;
  }
}
