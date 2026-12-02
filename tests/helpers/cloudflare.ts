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
