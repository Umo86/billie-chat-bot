import { afterEach, describe, expect, it } from "vitest";
import {
  deleteStoredFile,
  finishMultipart,
  PART_BYTES,
  partCount,
  partSize,
  putFile,
  putPart,
  r2Key,
  readStoredFile,
  startMultipart,
  storageBackend,
} from "@/lib/storage";
import { readExactly, readTicket, signTicket, TICKET_MS, type UploadTicket } from "@/lib/uploads";
import { fakeBucket, inWorker } from "../helpers/cloudflare";

const saved = process.env.BILLIE_ENV;
afterEach(() => {
  if (saved === undefined) Reflect.deleteProperty(process.env, "BILLIE_ENV");
  else process.env.BILLIE_ENV = saved;
});

describe("where files go", () => {
  it("goes to R2 on the Worker, kept private under an unguessable key", async () => {
    const FILES = fakeBucket();
    await inWorker({ FILES }, async () => {
      expect(storageBackend()).toBe("r2");
      const key = await putFile(
        "Exhibitor Manual 2027.pdf",
        Buffer.from("%PDF"),
        "application/pdf",
      );
      expect(key).toMatch(/^r2:sources\/[0-9a-f-]{36}\/Exhibitor-Manual-2027\.pdf$/);
      const stored = FILES.objects.get(key.slice(3));
      expect(stored?.contentType).toBe("application/pdf");
      expect((await readStoredFile(key)).toString()).toBe("%PDF");
      await deleteStoredFile(key);
      expect(FILES.objects.size).toBe(0);
      await expect(readStoredFile(key)).rejects.toThrow(/not found/);
    });
  });

  it("reads files uploaded to Vercel Blob from R2 under the same pathname", async () => {
    const FILES = fakeBucket();
    await FILES.put("sources/old-manual-AbC123.pdf", new TextEncoder().encode("old"));
    await inWorker({ FILES }, async () => {
      expect((await readStoredFile("blob:sources/old-manual-AbC123.pdf")).toString()).toBe("old");
    });
  });

  it("never reads outside the bucket's keys", () => {
    expect(r2Key("r2:sources/a/b.pdf")).toBe("sources/a/b.pdf");
    expect(r2Key("blob:sources/../x")).toBeNull();
    expect(r2Key("r2:")).toBeNull();
    expect(r2Key("local:sources/a")).toBeNull();
  });

  it("uses a local folder off Cloudflare, and nothing on a deployment without R2", async () => {
    Reflect.deleteProperty(process.env, "BILLIE_ENV");
    expect(storageBackend()).toBe("local");
    const key = await putFile("note.txt", Buffer.from("hello"), "text/plain");
    expect(key).toMatch(/^local:sources\//);
    expect((await readStoredFile(key)).toString()).toBe("hello");
    await deleteStoredFile(key);
    process.env.BILLIE_ENV = "production";
    expect(storageBackend()).toBe("none");
    await expect(putFile("x.txt", Buffer.from("x"), "text/plain")).rejects.toThrow(
      /storage isn't set up/,
    );
  });
});

describe("big files in parts", () => {
  it("splits into equal parts of at least 5 MiB, with the rest last", () => {
    expect(PART_BYTES).toBeGreaterThanOrEqual(5 * 1024 * 1024);
    const size = PART_BYTES * 2 + 10;
    expect(partCount(size)).toBe(3);
    expect(partSize(size, 1)).toBe(PART_BYTES);
    expect(partSize(size, 3)).toBe(10);
    expect(partSize(size, 4)).toBe(0);
    expect(partSize(size, 0)).toBe(0);
    expect(partSize(size, 1.5)).toBe(0);
    expect(partCount(50 * 1024 * 1024)).toBeLessThanOrEqual(10);
  });

  it("joins the parts into one private file", async () => {
    const FILES = fakeBucket();
    await inWorker({ FILES }, async () => {
      const { uploadId } = await startMultipart("sources/x/manual.pdf", "application/pdf");
      const a = await putPart("sources/x/manual.pdf", uploadId, 1, new ArrayBuffer(PART_BYTES));
      const b = await putPart("sources/x/manual.pdf", uploadId, 2, new ArrayBuffer(3));
      expect(await finishMultipart("sources/x/manual.pdf", uploadId, [a, b])).toBe(PART_BYTES + 3);
    });
  });
});

describe("upload tickets", () => {
  const env = { CRON_SECRET: "a-long-test-only-secret", BILLIE_ENV: "production" };
  const t: UploadTicket = {
    key: "sources/abc/manual.pdf",
    uploadId: "u1",
    kbId: "kb1",
    actorId: "user-1",
    size: 123,
    name: "manual.pdf",
    type: "application/pdf",
    expires: Date.now() + TICKET_MS,
  };

  it("round-trips for the person who started the upload", () => {
    const ticket = signTicket(t, env)!;
    expect(readTicket(ticket, "user-1", Date.now(), env)).toEqual(t);
  });
  it("is refused for anyone else, once expired, or when changed", () => {
    const ticket = signTicket(t, env)!;
    expect(readTicket(ticket, "user-2", Date.now(), env)).toBeNull();
    expect(readTicket(ticket, "user-1", t.expires + 1, env)).toBeNull();
    const [body, sig] = ticket.split(".");
    const other = Buffer.from(JSON.stringify({ ...t, kbId: "kb2" })).toString("base64url");
    expect(readTicket(`${other}.${sig}`, "user-1", Date.now(), env)).toBeNull();
    expect(readTicket(`${body}.${sig}x`, "user-1", Date.now(), env)).toBeNull();
    expect(readTicket(`${body}`, "user-1", Date.now(), env)).toBeNull();
    expect(readTicket(ticket, "user-1", Date.now(), { ...env, CRON_SECRET: "another" })).toBeNull();
  });
  it("can't be made on a deployment without CRON_SECRET", () => {
    expect(signTicket(t, { BILLIE_ENV: "production" })).toBeNull();
  });
  it("carries the name and type it was made for, and refuses one without", () => {
    const ticket = signTicket(t, env)!;
    expect(readTicket(ticket, "user-1", Date.now(), env)).toMatchObject({
      name: "manual.pdf",
      type: "application/pdf",
    });
    const noName: Partial<UploadTicket> = { ...t };
    delete noName.name;
    expect(
      readTicket(signTicket(noName as UploadTicket, env)!, "user-1", Date.now(), env),
    ).toBeNull();
  });
  it("only points into the sources folder", () => {
    const ticket = signTicket({ ...t, key: "elsewhere/x" }, env)!;
    expect(readTicket(ticket, "user-1", Date.now(), env)).toBeNull();
  });
});

describe("reading a part's body", () => {
  const bodyOf = (chunks: number[], pulled: { n: number }) => {
    let i = 0;
    return new Request("https://billie.test/x", {
      method: "PUT",
      body: new ReadableStream<Uint8Array>({
        pull(c) {
          if (i >= chunks.length) return c.close();
          pulled.n += chunks[i];
          c.enqueue(new Uint8Array(chunks[i++]).fill(7));
        },
      }),
      duplex: "half",
    } as RequestInit);
  };

  it("accepts exactly the size, however it arrives in pieces", async () => {
    const out = await readExactly(bodyOf([4, 4, 2], { n: 0 }), 10);
    expect((out as ArrayBuffer).byteLength).toBe(10);
    expect(new Uint8Array(out as ArrayBuffer).every((b) => b === 7)).toBe(true);
  });
  it("stops reading as soon as there is more than the size", async () => {
    const pulled = { n: 0 };
    expect(await readExactly(bodyOf(Array(1000).fill(100), pulled), 250)).toBe("too-big");
    expect(pulled.n).toBeLessThan(1000);
  });
  it("says so when the body ends early or is missing", async () => {
    expect(await readExactly(bodyOf([4], { n: 0 }), 10)).toBe("short");
    expect(await readExactly(new Request("https://billie.test/x"), 10)).toBe("short");
  });
});
