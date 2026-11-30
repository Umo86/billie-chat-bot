import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/lib/authz";
import type { R2BucketLike } from "@/lib/platform";

/**
 * File storage on Cloudflare R2: Cloudflare is simulated the way workerd
 * looks (navigator.userAgent) with an in-memory bucket in the request
 * context the Workers build keeps under its symbol.
 */
const who = vi.hoisted(() => ({ actor: null as Actor | null }));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => who.actor }));

import {
  deleteStoredFile,
  putFile,
  readStoredFile,
  storageBackend,
  storedBlobSize,
} from "@/lib/storage";
import { PUT } from "@/app/api/files/upload/route";
import { MAX_FILE_BYTES } from "@/lib/knowledge/files";

const CTX = Symbol.for("__cloudflare-context__");

class FakeBucket implements R2BucketLike {
  objects = new Map<string, { bytes: Uint8Array; contentType?: string }>();
  async put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string,
    options?: { httpMetadata?: { contentType?: string } },
  ) {
    let bytes: Uint8Array;
    if (typeof value === "string") bytes = new TextEncoder().encode(value);
    else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
    else if (ArrayBuffer.isView(value))
      bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
    else bytes = new Uint8Array(await new Response(value).arrayBuffer());
    this.objects.set(key, { bytes, contentType: options?.httpMetadata?.contentType });
    return {};
  }
  async get(key: string) {
    const o = this.objects.get(key);
    if (!o) return null;
    return { arrayBuffer: async () => o.bytes.slice().buffer };
  }
  async head(key: string) {
    const o = this.objects.get(key);
    return o ? { size: o.bytes.byteLength } : null;
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
}

let bucket: FakeBucket;

function onCloudflare(withBucket = true) {
  vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
  (globalThis as Record<symbol, unknown>)[CTX] = {
    env: withBucket ? { FILES: bucket } : {},
    ctx: {},
  };
}

const editor: Actor = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "editor@example.com",
  name: "Ed Itor",
  role: "editor",
  status: "active",
};

beforeEach(() => {
  bucket = new FakeBucket();
  who.actor = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as Record<symbol, unknown>)[CTX];
});

describe("storage backend", () => {
  it("is R2 on Cloudflare with the FILES binding", () => {
    onCloudflare();
    expect(storageBackend()).toBe("r2");
  });

  it("is none (never local) on Cloudflare without the binding", () => {
    onCloudflare(false);
    expect(storageBackend()).toBe("none");
  });

  it("is not R2 off Cloudflare, even with a bucket in the context", () => {
    (globalThis as Record<symbol, unknown>)[CTX] = { env: { FILES: bucket }, ctx: {} };
    expect(storageBackend()).not.toBe("r2");
  });
});

describe("R2 files", () => {
  it("puts, reads, sizes and deletes", async () => {
    onCloudflare();
    const key = await putFile("Exhibitor manual 2027.pdf", Buffer.from("hello"), "application/pdf");
    expect(key).toMatch(/^r2:sources\/[0-9a-f-]{36}\/Exhibitor-manual-2027\.pdf$/);
    const pathname = key.slice("r2:".length);
    expect(bucket.objects.get(pathname)?.contentType).toBe("application/pdf");

    expect((await readStoredFile(key)).toString()).toBe("hello");
    expect(await storedBlobSize(pathname)).toBe(5);

    await deleteStoredFile(key);
    expect(bucket.objects.size).toBe(0);
    expect(await storedBlobSize(pathname)).toBeNull();
    await expect(readStoredFile(key)).rejects.toThrow(/not found/);
  });

  it("reads and deletes legacy blob: keys from R2 on Cloudflare", async () => {
    onCloudflare();
    await bucket.put("sources/old-manual-abc.pdf", "from vercel");
    expect((await readStoredFile("blob:sources/old-manual-abc.pdf")).toString()).toBe(
      "from vercel",
    );
    await deleteStoredFile("blob:sources/old-manual-abc.pdf");
    expect(bucket.objects.size).toBe(0);
  });

  it("refuses to store files on Cloudflare without the binding", async () => {
    onCloudflare(false);
    await expect(putFile("a.txt", Buffer.from("x"), "text/plain")).rejects.toThrow(
      /storage isn't set up/,
    );
  });
});

function upload(body: string, query: Record<string, string>, length?: number) {
  const bytes = new TextEncoder().encode(body);
  const qs = new URLSearchParams(query).toString();
  return new Request(`http://localhost/api/files/upload?${qs}`, {
    method: "PUT",
    body: bytes,
    headers: { "content-length": String(length ?? bytes.byteLength) },
  });
}

describe("PUT /api/files/upload", () => {
  const pdf = { name: "manual.pdf", type: "application/pdf" };

  it("refuses when R2 isn't bound", async () => {
    onCloudflare(false);
    who.actor = editor;
    const res = await PUT(upload("x", pdf));
    expect(res.status).toBe(400);
  });

  it("refuses people who aren't signed in", async () => {
    onCloudflare();
    const res = await PUT(upload("x", pdf));
    expect(res.status).toBe(401);
    expect(bucket.objects.size).toBe(0);
  });

  it("refuses people who can't edit knowledge", async () => {
    onCloudflare();
    who.actor = { ...editor, role: "agent" };
    const res = await PUT(upload("x", pdf));
    expect(res.status).toBe(403);
    expect(bucket.objects.size).toBe(0);
  });

  it("refuses file types Billie doesn't read", async () => {
    onCloudflare();
    who.actor = editor;
    const res = await PUT(upload("x", { name: "run.exe", type: "application/x-msdownload" }));
    expect(res.status).toBe(415);
    expect(bucket.objects.size).toBe(0);
  });

  it("refuses files over the limit from the declared size", async () => {
    onCloudflare();
    who.actor = editor;
    const res = await PUT(upload("x", pdf, MAX_FILE_BYTES + 1));
    expect(res.status).toBe(413);
    expect(bucket.objects.size).toBe(0);
  });

  it("refuses a body longer than its declared size", async () => {
    onCloudflare();
    who.actor = editor;
    const req = new Request(`http://localhost/api/files/upload?${new URLSearchParams(pdf)}`, {
      method: "PUT",
      body: "far more than three bytes",
      headers: { "content-length": "3" },
    });
    const res = await PUT(req);
    expect(res.status).toBe(413);
    expect(bucket.objects.size).toBe(0);
  });

  it("stores the file in R2 and returns its pathname", async () => {
    onCloudflare();
    who.actor = editor;
    const res = await PUT(upload("%PDF-1.7 manual", { name: "UKCW manual.pdf", type: pdf.type }));
    expect(res.status).toBe(200);
    const { pathname } = (await res.json()) as { pathname: string };
    expect(pathname).toMatch(/^sources\/[0-9a-f-]{36}\/UKCW-manual\.pdf$/);
    expect(bucket.objects.get(pathname)?.contentType).toBe("application/pdf");
    expect(await storedBlobSize(pathname)).toBe("%PDF-1.7 manual".length);
    expect((await readStoredFile(`r2:${pathname}`)).toString()).toBe("%PDF-1.7 manual");
  });
});
