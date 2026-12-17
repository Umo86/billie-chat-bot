import { billieDBSelected, requireBillieDB } from "../billiedb";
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
// The VPS forwards this command only to the dedicated BillieDB container.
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
      username: "billiedb-runtime",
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
  if (!billieDBSelected(env)) {
    if (
      [
        env.DATABASE_URL,
        env.POSTGRES_URL,
        env.DIRECT_DATABASE_URL,
        env.DATABASE_URL_UNPOOLED,
        env.POSTGRES_URL_NON_POOLING,
      ].some((s) => s && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(s).hostname))
    )
      throw new Error("Remote database URLs disabled");
    if (
      env.VERCEL ||
      env.VERCEL_ENV === "production" ||
      env.BILLIE_ISOLATED_DB ||
      env.BILLIE_PRIVATE_DB
    )
      throw new Error("Missing production BillieDB connection");
    return false;
  }
  requireBillieDB(env);
  return true;
}

export function privateDatabase(): PoolConfig {
  requireBillieDB();
  const raw = process.env.BILLIEDB_CONNECTION;
  if (!raw) throw new Error("Private database configuration missing");
  let access: Access;
  try {
    access = JSON.parse(raw);
  } catch {
    throw new Error("Invalid private database configuration");
  }
  if (!access || typeof access !== "object")
    throw new Error("Invalid private database configuration");
  if (
    access.host !== "187.124.118.228" ||
    access.user !== "billiedb_app" ||
    !access.password ||
    !access.privateKey ||
    !access.fingerprint
  )
    throw new Error("Incomplete private database configuration");
  return {
    host: "127.0.0.1",
    port: 5432,
    database: "postgres",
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
