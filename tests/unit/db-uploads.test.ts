import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { sources } from "@/lib/db/schema";
import type { Actor } from "@/lib/authz";
import { PART_BYTES } from "@/lib/storage";
import { hasDb, makeBot, makeUser } from "../helpers/db";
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
});
