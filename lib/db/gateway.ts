import { request } from "node:http";
import { createHash } from "node:crypto";
import { Client } from "ssh2";
import { BILLIEDB_URL, requireBillieDB } from "../billiedb";

// Only management requests use the private gateway. Public object routes
// still pass through the site's HTTPS and upload limits.
export const managementFetch: typeof fetch = async (input, init) => {
  requireBillieDB();
  const req = new Request(input, init);
  const target = new URL(req.url);
  if (target.origin !== BILLIEDB_URL) throw Error("Unexpected Supabase target");
  if (!/^\/(auth\/v1\/admin|storage\/v1\/bucket)(\/|$)/.test(target.pathname))
    return fetch(req, { redirect: "error" });
  const access = JSON.parse(process.env.BILLIEDB_CONNECTION!);
  if (access.host !== "187.124.118.228") throw Error("Unexpected SSH target");
  const body = req.body ? Buffer.from(await req.arrayBuffer()) : undefined;
  const ssh = new Client();
  let timer: NodeJS.Timeout | undefined;
  try {
    return await new Promise<Response>((resolve, reject) => {
      timer = setTimeout(() => reject(Error("BillieDB gateway timeout")), 20000);
      ssh.on("error", reject);
      ssh.once("close", () => reject(Error("BillieDB gateway closed")));
      ssh.once("ready", () =>
        ssh.exec("gateway", (error, channel) => {
          if (error) return reject(error);
          channel.on("error", reject);
          channel.stderr.resume();
          const headers = Object.fromEntries(req.headers);
          headers.host = target.host;
          headers.connection = "close";
          if (body) headers["content-length"] = String(body.length);
          const call = request(
            {
              method: req.method,
              path: target.pathname + target.search,
              headers,
              createConnection: () => channel as unknown as import("node:net").Socket,
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on("data", (b) => chunks.push(b));
              res.once("error", reject);
              res.once("end", () =>
                resolve(
                  new Response(res.statusCode === 204 ? null : Buffer.concat(chunks), {
                    status: res.statusCode,
                    headers: { "Content-Type": res.headers["content-type"] ?? "application/json" },
                  }),
                ),
              );
            },
          );
          call.once("error", reject);
          call.end(body);
        }),
      );
      ssh.connect({
        host: access.host,
        username: "billiedb-runtime",
        privateKey: Buffer.from(access.privateKey, "base64"),
        readyTimeout: 10000,
        algorithms: { serverHostKey: ["ssh-ed25519"] },
        hostVerifier: (key: Buffer) =>
          createHash("sha256").update(key).digest("base64").replace(/=+$/, "") ===
          access.fingerprint,
      });
    });
  } finally {
    clearTimeout(timer);
    ssh.end();
  }
};
