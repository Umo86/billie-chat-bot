import { createHash } from "node:crypto";
import { Socket } from "node:net";
import { Duplex } from "node:stream";
import { Client as SSH, type ClientChannel } from "ssh2";
import type { PoolConfig } from "pg";

type Access = {
  host: string;
  privateKey: string;
  fingerprint: string;
  user: string;
  password: string;
};

// Each PostgreSQL client owns a single authenticated, pinned SSH channel.
// The VPS forces the command to the session pooler on loopback.
class DatabaseStream extends Duplex {
  private socket = new Socket();
  ref() {
    this.socket.ref();
    return this;
  }
  unref() {
    this.socket.unref();
    return this;
  }
  private ssh = new SSH();
  private channel?: ClientChannel;
  constructor(private access: Access) {
    super();
  }
  setNoDelay() {
    return this;
  }
  setKeepAlive() {
    return this;
  }
  connect() {
    const { host, privateKey, fingerprint } = this.access;
    this.ssh.on("error", (err) => this.destroy(err));
    this.ssh.on("close", () => this.destroy());
    this.ssh.once("ready", () => {
      this.ssh.exec("postgres", (err, channel) => {
        if (err) return this.destroy(err);
        if (this.destroyed) {
          channel.destroy();
          return;
        }
        this.channel = channel;
        channel.on("data", (b: Buffer) => {
          if (!this.push(b)) channel.pause();
        });
        channel.on("error", (e: Error) => this.destroy(e));
        channel.once("close", () => this.destroy());
        channel.once("end", () => this.push(null));
        channel.stderr.resume();
        this.emit("connect");
      });
    });
    this.socket.connect(22, host);
    this.ssh.connect({
      host,
      sock: this.socket,
      username: "billie-db",
      privateKey: Buffer.from(privateKey, "base64"),
      readyTimeout: 10000,
      keepaliveInterval: 15000,
      algorithms: { serverHostKey: ["ssh-ed25519"] },
      hostVerifier: (key: Buffer) =>
        createHash("sha256").update(key).digest("base64").replace(/=+$/, "") === fingerprint,
    });
    return this;
  }
  _read() {
    this.channel?.resume();
  }
  _write(data: Buffer, _enc: BufferEncoding, cb: (error?: Error | null) => void) {
    if (!this.channel) return cb(new Error("Database channel unavailable"));
    this.channel.write(data, cb);
  }
  _final(cb: () => void) {
    this.channel?.end();
    cb();
  }
  _destroy(error: Error | null, cb: (error: Error | null) => void) {
    this.channel?.destroy();
    this.ssh.end();
    this.socket.destroy();
    cb(error);
  }
}
export function usesPrivateDatabase(env: Record<string, string | undefined> = process.env) {
  const configured = Boolean(env.BILLIE_ISOLATED_DB?.trim());
  if (env.VERCEL_ENV === "production" && !configured)
    throw new Error("Missing production Supabase configuration");
  if (configured && (env.TEST_DATABASE_URL || env.E2E_DATABASE_URL || env.NODE_ENV === "test"))
    throw new Error("Private database access is disabled in tests");
  return configured;
}

export function privateDatabase(): PoolConfig {
  const raw = process.env.BILLIE_ISOLATED_DB;
  if (!raw) throw new Error("Private database configuration missing");
  let access: Access;
  try {
    access = JSON.parse(raw);
  } catch {
    throw new Error("Invalid private database configuration");
  }
  if (!access || typeof access !== "object")
    throw new Error("Invalid private database configuration");
  if (!access.host || !access.user || !access.password || !access.privateKey || !access.fingerprint)
    throw new Error("Incomplete private database configuration");
  return {
    host: "127.0.0.1",
    port: 5432,
    database: "billie",
    user: access.user,
    password: access.password,
    ssl: false,
    stream: () => new DatabaseStream(access),
    max: 4,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 15000,
    application_name: "billie",
  };
}
