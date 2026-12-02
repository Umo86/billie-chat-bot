/**
 * One-off, for the move from Vercel: copies every uploaded file from Vercel
 * Blob into the R2 bucket billie-files (EU jurisdiction) under the same
 * pathname, so the "blob:" keys already in the database keep working
 * (lib/storage.ts reads them from R2). Safe to run again: it copies over.
 *
 *   BLOB_READ_WRITE_TOKEN=… pnpm tsx scripts/copy-blob-to-r2.ts
 *
 * Needs `wrangler login` first (it uploads with `wrangler r2 object put`).
 * Prints pathnames and counts only, never the token. Delete this script and
 * the @vercel/blob dev dependency once the copy is done (docs/cloudflare.md).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { get, list } from "@vercel/blob";

const BUCKET = "billie-files";

async function main() {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    console.error("Set BLOB_READ_WRITE_TOKEN (Vercel → Storage → your Blob store) first.");
    process.exit(1);
  }
  const dir = mkdtempSync(path.join(tmpdir(), "billie-blob-"));
  let copied = 0;
  let failed = 0;
  try {
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: "sources/", cursor, limit: 500 });
      for (const blob of page.blobs) {
        if (blob.pathname.split("/").includes("..")) continue;
        try {
          const res = await get(blob.pathname, { access: "private" });
          if (!res || res.statusCode !== 200) throw new Error("not found");
          const file = path.join(dir, "file");
          writeFileSync(file, Buffer.from(await new Response(res.stream).arrayBuffer()));
          execFileSync(
            "pnpm",
            [
              "exec",
              "wrangler",
              "r2",
              "object",
              "put",
              `${BUCKET}/${blob.pathname}`,
              "--file",
              file,
              "--jurisdiction",
              "eu",
              "--remote",
              ...(res.blob.contentType ? ["--content-type", res.blob.contentType] : []),
            ],
            { stdio: ["ignore", "ignore", "inherit"] },
          );
          copied++;
          console.log(`copied ${blob.pathname}`);
        } catch (err) {
          failed++;
          console.error(`not copied ${blob.pathname}:`, err instanceof Error ? err.message : err);
        }
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`${copied} copied, ${failed} not copied.`);
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
