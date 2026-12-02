/**
 * Runs code as if inside a Cloudflare Worker request: OpenNext keeps the
 * request's bindings and ExecutionContext on a global symbol, which
 * getCloudflareContext() reads, so tests set the same symbol. The bindings
 * are stand-ins (a Hyperdrive pointing at the test database, an in-memory
 * R2 bucket, a queue that records what was sent).
 */
const KEY = Symbol.for("__cloudflare-context__");

type Store = { env: Record<string, unknown>; ctx: FakeContext; cf: undefined };
let current: Store | undefined;

Object.defineProperty(globalThis, KEY, {
  configurable: true,
  get: () => current,
});

export class FakeContext {
  waiting: Promise<unknown>[] = [];
  waitUntil(p: Promise<unknown>) {
    this.waiting.push(p);
  }
  passThroughOnException() {}
  async settle() {
    await Promise.allSettled(this.waiting);
  }
}

export async function inWorker<T>(
  env: Record<string, unknown>,
  work: (ctx: FakeContext) => Promise<T>,
  ctx = new FakeContext(),
): Promise<T> {
  const before = current;
  current = { env, ctx, cf: undefined };
  try {
    return await work(ctx);
  } finally {
    current = before;
  }
}

/** A queue binding that keeps what it was sent. */
export function fakeQueue<T = unknown>() {
  const sent: T[] = [];
  return {
    sent,
    async send(body: T) {
      sent.push(body);
    },
    async sendBatch(messages: { body: T }[]) {
      for (const m of messages) sent.push(m.body);
    },
  };
}

/** An in-memory R2 bucket with the calls Billie makes (put, get, head, delete, multipart). */
export function fakeBucket() {
  const objects = new Map<string, { bytes: Uint8Array; contentType?: string }>();
  const uploads = new Map<string, { key: string; parts: Map<number, Uint8Array> }>();
  let next = 0;
  const toBytes = async (v: unknown): Promise<Uint8Array> => {
    if (v instanceof Uint8Array) return new Uint8Array(v);
    if (v instanceof ArrayBuffer) return new Uint8Array(v);
    return new Uint8Array(await new Response(v as BodyInit).arrayBuffer());
  };
  const meta = (key: string) => {
    const o = objects.get(key);
    return o
      ? { key, size: o.bytes.byteLength, httpMetadata: { contentType: o.contentType } }
      : null;
  };
  return {
    objects,
    uploads,
    async put(key: string, value: unknown, opts?: { httpMetadata?: { contentType?: string } }) {
      objects.set(key, {
        bytes: await toBytes(value),
        contentType: opts?.httpMetadata?.contentType,
      });
      return meta(key);
    },
    async get(key: string) {
      const o = objects.get(key);
      if (!o) return null;
      return { ...meta(key), arrayBuffer: async () => o.bytes.slice().buffer };
    },
    async head(key: string) {
      return meta(key);
    },
    async delete(key: string) {
      objects.delete(key);
    },
    async createMultipartUpload(key: string) {
      const uploadId = `upload-${++next}`;
      uploads.set(uploadId, { key, parts: new Map() });
      return { key, uploadId };
    },
    resumeMultipartUpload(key: string, uploadId: string) {
      const up = () => {
        const u = uploads.get(uploadId);
        if (!u || u.key !== key) throw new Error("No such upload");
        return u;
      };
      return {
        key,
        uploadId,
        async uploadPart(n: number, value: unknown) {
          up().parts.set(n, await toBytes(value));
          return { partNumber: n, etag: `etag-${uploadId}-${n}` };
        },
        async complete(parts: { partNumber: number; etag: string }[]) {
          const u = up();
          const chunks = parts.map((p) => {
            const c = u.parts.get(p.partNumber);
            if (!c || p.etag !== `etag-${uploadId}-${p.partNumber}`) throw new Error("Bad part");
            return c;
          });
          const size = chunks.reduce((a, c) => a + c.byteLength, 0);
          const all = new Uint8Array(size);
          let at = 0;
          for (const c of chunks) {
            all.set(c, at);
            at += c.byteLength;
          }
          objects.set(key, { bytes: all });
          uploads.delete(uploadId);
          return meta(key);
        },
        async abort() {
          uploads.delete(uploadId);
        },
      };
    },
  };
}
