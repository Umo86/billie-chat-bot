/**
 * The Workers runtime types Billie uses, as globals for cloudflare-env.d.ts
 * and the Worker code. Taken from @cloudflare/workers-types' importable
 * entry rather than wrangler's full runtime types, which would replace the
 * browser's fetch types (Response.json() returning unknown) across the app.
 */
import type * as W from "@cloudflare/workers-types";

declare global {
  type R2Bucket = W.R2Bucket;
  type R2Object = W.R2Object;
  type R2ObjectBody = W.R2ObjectBody;
  type R2MultipartUpload = W.R2MultipartUpload;
  type R2UploadedPart = W.R2UploadedPart;
  type Hyperdrive = W.Hyperdrive;
  type Queue<Body = unknown> = W.Queue<Body>;
  type MessageBatch<Body = unknown> = W.MessageBatch<Body>;
  type Fetcher = W.Fetcher;
  type ExecutionContext = W.ExecutionContext;
  type ScheduledController = W.ScheduledController;
}
export {};
