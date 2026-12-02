import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { botMembers, sources } from "@/lib/db/schema";
import type { Actor } from "@/lib/authz";
import { PART_BYTES } from "@/lib/storage";
import { hasDb, makeBot, makeUser, putOnBot } from "../helpers/db";
import { fakeBucket, inWorker } from "../helpers/cloudflare";

/**
 * A big file uploaded in parts, end to end: startUploadAction, the parts
 * through /api/files/upload, registerUploadAction. The signed-in person is
 * a stand-in; everything else (permissions, R2 calls, the database) is real.
 */
let actor: Actor | null = null;
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => actor }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/kick", () => ({ kickJobs: async () => undefined }));

const { startUploadAction, registerUploadAction, abortUploadAction } =
  await import("@/app/actions/knowledge");
const { PUT } = await import("@/app/api/files/upload/route");

const savedSecret = process.env.CRON_SECRET;
beforeAll(() => {
  process.env.CRON_SECRET = "test-only-cron-secret-for-uploads";
});
afterAll(() => {
  if (savedSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = savedSecret;
});

function part(ticket: string, n: number, bytes: Uint8Array) {
  return PUT(
    new Request(`https://billie.test/api/files/upload?part=${n}`, {
      method: "PUT",
      headers: { "x-upload-ticket": ticket, "content-length": String(bytes.byteLength) },
      body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
    }),
  );
}

/** A part sent as a stream: `sent` counts the bytes the route actually pulled. */
function streamed(ticket: string, n: number, total: number, chunk: number, length?: number) {
  const sent = { bytes: 0 };
  let left = total;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (left <= 0) return controller.close();
      const size = Math.min(chunk, left);
      left -= size;
      sent.bytes += size;
      controller.enqueue(new Uint8Array(size).fill(65));
    },
  });
  const headers: Record<string, string> = { "x-upload-ticket": ticket };
  if (length !== undefined) headers["content-length"] = String(length);
  const request = new Request(`https://billie.test/api/files/upload?part=${n}`, {
    method: "PUT",
    headers,
    body,
    duplex: "half",
  } as RequestInit);
  return { sent, response: PUT(request) };
}

describe.skipIf(!hasDb)("big uploads in parts", () => {
  it("uploads, joins and records the file in R2", async () => {
    actor = await makeUser("editor");
    const { kb } = await makeBot();
    const FILES = fakeBucket();
    const size = PART_BYTES + 5;
    await inWorker({ FILES }, async () => {
      // An editor who isn't on the bot can't start one.
      const refused = await startUploadAction({
        kbId: kb.id,
        name: "m.pdf",
        size,
        type: "application/pdf",
      });
      expect(refused.ok).toBe(false);

      actor = await makeUser("admin");
      const started = await startUploadAction({
        kbId: kb.id,
        name: "Manual 2027.pdf",
        size,
        type: "application/pdf",
      });
      expect(started.ok).toBe(true);
      const { ticket, parts: count, partBytes } = started.ok ? started.data! : ({} as never);
      expect(count).toBe(2);
      expect(partBytes).toBe(PART_BYTES);

      // Wrong sizes and parts that aren't in the upload are refused.
      expect((await part(ticket, 2, new Uint8Array(4))).status).toBe(400);
      expect((await part(ticket, 3, new Uint8Array(5))).status).toBe(400);
      expect((await part("nonsense", 1, new Uint8Array(PART_BYTES))).status).toBe(400);

      const r1 = await part(ticket, 1, new Uint8Array(PART_BYTES).fill(65));
      const r2 = await part(ticket, 2, new Uint8Array(5).fill(66));
      expect(r1.status).toBe(200);
      const parts = [await r1.json(), await r2.json()];

      const done = await registerUploadAction({
        kbId: kb.id,
        ticket,
        parts,
        name: "Manual 2027.pdf",
        type: "application/pdf",
      });
      expect(done.ok).toBe(true);
      const id = done.ok ? done.data!.id : "";
      const row = await db.query.sources.findFirst({ where: eq(sources.id, id) });
      expect(row?.fileKey).toMatch(/^r2:sources\/.+\/Manual-2027\.pdf$/);
      expect(row?.fileSize).toBe(size);
      expect(FILES.objects.get(row!.fileKey!.slice(3))?.bytes.byteLength).toBe(size);
    });
  });

  it("refuses parts from someone else, or once signed out", async () => {
    actor = await makeUser("admin");
    const { kb } = await makeBot();
    const FILES = fakeBucket();
    await inWorker({ FILES }, async () => {
      const started = await startUploadAction({
        kbId: kb.id,
        name: "a.csv",
        size: 10,
        type: "text/csv",
      });
      const ticket = started.ok ? started.data!.ticket : "";
      actor = await makeUser("admin");
      expect((await part(ticket, 1, new Uint8Array(10))).status).toBe(400);
      actor = null;
      expect((await part(ticket, 1, new Uint8Array(10))).status).toBe(401);
    });
  });

  it("won't record a file whose parts don't add up, and can give up", async () => {
    actor = await makeUser("admin");
    const { kb } = await makeBot();
    const FILES = fakeBucket();
    await inWorker({ FILES }, async () => {
      const started = await startUploadAction({
        kbId: kb.id,
        name: "b.csv",
        size: PART_BYTES + 1,
        type: "text/csv",
      });
      const ticket = started.ok ? started.data!.ticket : "";
      const r1 = await part(ticket, 1, new Uint8Array(PART_BYTES));
      const missing = await registerUploadAction({
        kbId: kb.id,
        ticket,
        parts: [await r1.json()],
        name: "b.csv",
        type: "text/csv",
      });
      expect(missing.ok).toBe(false);
      expect((await abortUploadAction({ ticket })).ok).toBe(true);
      expect(FILES.uploads.size).toBe(0);
      expect(FILES.objects.size).toBe(0);
    });
  });

  it("isn't offered without R2 (next dev and tests use the small-file route)", async () => {
    actor = await makeUser("admin");
    const { kb } = await makeBot();
    const r = await startUploadAction({ kbId: kb.id, name: "c.csv", size: 10, type: "text/csv" });
    expect(r.ok).toBe(false);
  });

  it("refuses a part with no Content-Length without reading it", async () => {
    actor = await makeUser("admin");
    const { kb } = await makeBot();
    await inWorker({ FILES: fakeBucket() }, async () => {
      const started = await startUploadAction({
        kbId: kb.id,
        name: "d.csv",
        size: 1000,
        type: "text/csv",
      });
      const ticket = started.ok ? started.data!.ticket : "";
      const chunked = streamed(ticket, 1, 1000, 100);
      const res = await chunked.response;
      expect(res.status).toBe(411);
      expect((await res.json()).error).toMatch(/size/);
      expect(chunked.sent.bytes).toBeLessThanOrEqual(100);
      // A length that isn't the part's size is refused too.
      expect((await streamed(ticket, 1, 1000, 100, 999).response).status).toBe(400);
      expect((await streamed(ticket, 1, 1000, 100, 5000).response).status).toBe(400);
    });
  });

  it("stops reading a stream that runs past the part's size", async () => {
    actor = await makeUser("admin");
    const { kb } = await makeBot();
    await inWorker({ FILES: fakeBucket() }, async () => {
      const started = await startUploadAction({
        kbId: kb.id,
        name: "e.csv",
        size: 1000,
        type: "text/csv",
      });
      const ticket = started.ok ? started.data!.ticket : "";
      // Says 1000, sends 1,000,000 in 100-byte pieces.
      const big = streamed(ticket, 1, 1_000_000, 100, 1000);
      expect((await big.response).status).toBe(400);
      expect(big.sent.bytes).toBeLessThan(5000);
      // Says 1000, sends 900.
      expect((await streamed(ticket, 1, 900, 100, 1000).response).status).toBe(400);
      // Exactly 1000 is accepted.
      expect((await streamed(ticket, 1, 1000, 100, 1000).response).status).toBe(200);
    });
  });

  it("refuses the next part once the person is taken off the bot", async () => {
    const editor = await makeUser("editor");
    const { bot, kb } = await makeBot();
    await putOnBot(bot.id, editor.id);
    actor = editor;
    await inWorker({ FILES: fakeBucket() }, async () => {
      const started = await startUploadAction({
        kbId: kb.id,
        name: "f.csv",
        size: PART_BYTES + 3,
        type: "text/csv",
      });
      expect(started.ok).toBe(true);
      const ticket = started.ok ? started.data!.ticket : "";
      expect((await part(ticket, 1, new Uint8Array(PART_BYTES))).status).toBe(200);
      await db.delete(botMembers).where(eq(botMembers.userId, editor.id));
      const res = await part(ticket, 2, new Uint8Array(3));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toMatch(/don't work on this bot/);
    });
  });

  it("only registers the name and type the upload started with", async () => {
    actor = await makeUser("admin");
    const { kb } = await makeBot();
    const FILES = fakeBucket();
    await inWorker({ FILES }, async () => {
      const started = await startUploadAction({
        kbId: kb.id,
        name: "g.csv",
        size: 10,
        type: "text/csv",
      });
      const ticket = started.ok ? started.data!.ticket : "";
      const parts = [await (await part(ticket, 1, new Uint8Array(10))).json()];
      const renamed = await registerUploadAction({
        kbId: kb.id,
        ticket,
        parts,
        name: "other.csv",
        type: "text/csv",
      });
      expect(renamed.ok).toBe(false);
      const retyped = await registerUploadAction({
        kbId: kb.id,
        ticket,
        parts,
        name: "g.csv",
        type: "application/pdf",
      });
      expect(retyped.ok).toBe(false);
      const ok = await registerUploadAction({
        kbId: kb.id,
        ticket,
        parts,
        name: "g.csv",
        type: "text/csv",
      });
      expect(ok.ok).toBe(true);
    });
  });

  it("says in plain words when a file is too big or empty", async () => {
    actor = await makeUser("admin");
    const { kb } = await makeBot();
    const big = await startUploadAction({
      kbId: kb.id,
      name: "h.pdf",
      size: 51 * 1024 * 1024,
      type: "application/pdf",
    });
    expect(big).toMatchObject({ ok: false, error: "That file is too big. The limit is 50 MB." });
    const empty = await startUploadAction({ kbId: kb.id, name: "i.pdf", size: 0, type: "x" });
    expect(empty.ok).toBe(false);
  });
});
