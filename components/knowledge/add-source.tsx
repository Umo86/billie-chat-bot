"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Earth, FileUp, Globe, MessageSquareText, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { Note, Panel } from "@/components/ui/bits";
import { useRunner } from "@/components/ui/use-runner";
import { LearningPanel } from "@/components/knowledge/learning-panel";
import { LeaveOutFields } from "@/components/knowledge/website-list";
import type { LearningItem } from "@/lib/knowledge/learning";
import {
  addQaAction,
  addTextAction,
  addWebAction,
  addWebsiteAction,
  registerUploadAction,
  uploadFileAction,
} from "@/app/actions/knowledge";

type Tab = "file" | "text" | "qa" | "web";

/** Under this size a file goes through the server action; above it, straight to Blob or R2. */
const DIRECT_LIMIT = 4 * 1024 * 1024;

/** Where files are kept (storageBackend() on the server). */
type Backend = "r2" | "vercel-blob" | "local" | "none";

/** Content types by extension, for browsers that leave a file's type blank. */
const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  html: "text/html",
  htm: "text/html",
};

export function AddSource({
  kbId,
  accept,
  maxBytes,
  backend,
  filesOff = false,
}: {
  kbId: string;
  accept: string[];
  maxBytes: number;
  backend: Backend;
  /** True when no file storage is set up (Vercel Blob or the R2 bucket missing on a deployment). */
  filesOff?: boolean;
}) {
  const [tab, setTab] = useState<Tab>(filesOff ? "text" : "file");
  return (
    <Panel className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[1.05rem]">Add knowledge</h2>
        <Segmented<Tab>
          label="What to add"
          value={tab}
          onChange={setTab}
          options={[
            {
              value: "file",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <FileUp className="size-4" aria-hidden /> Files
                </span>
              ),
            },
            {
              value: "text",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Type className="size-4" aria-hidden /> Paste text
                </span>
              ),
            },
            {
              value: "qa",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquareText className="size-4" aria-hidden /> Typed answer
                </span>
              ),
            },
            {
              value: "web",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Globe className="size-4" aria-hidden /> Website
                </span>
              ),
            },
          ]}
        />
      </div>
      {tab === "file" && filesOff ? (
        <Note tone="warn">
          File uploads need somewhere to keep the files. An admin can add Vercel Blob to the project
          (Vercel → Storage → Blob), or bind the R2 bucket as FILES on Cloudflare, then reload this
          page. Until then, paste the text or add web pages.
        </Note>
      ) : tab === "file" ? (
        <FileDrop kbId={kbId} accept={accept} maxBytes={maxBytes} backend={backend} />
      ) : tab === "text" ? (
        <PasteText kbId={kbId} />
      ) : tab === "qa" ? (
        <TypedAnswer kbId={kbId} />
      ) : (
        <Website kbId={kbId} />
      )}
    </Panel>
  );
}

/** PUTs a file to the R2 upload route, reporting progress; resolves to its pathname. */
function putToR2(file: File, type: string, onPct: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const qs = new URLSearchParams({ name: file.name, type });
    xhr.open("PUT", `/api/files/upload?${qs.toString()}`);
    xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onPct(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let body: { pathname?: string; error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText) as typeof body;
      } catch {
        // Not JSON: fall through to the generic message.
      }
      if (xhr.status >= 200 && xhr.status < 300 && body.pathname) resolve(body.pathname);
      else reject(new UploadRefused(body.error ?? `${file.name} couldn't be uploaded. Try again.`));
    };
    xhr.onerror = () => reject(new Error("network error"));
    xhr.send(file);
  });
}

class UploadRefused extends Error {}

function FileDrop({
  kbId,
  accept,
  maxBytes,
  backend,
}: {
  kbId: string;
  accept: string[];
  maxBytes: number;
  backend: Backend;
}) {
  const blobUploads = backend === "vercel-blob" || backend === "r2";
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<{ name: string; pct: number } | null>(null);
  // Files uploaded here, followed until Billie has read them ("Billie is learning").
  const [learning, setLearning] = useState<LearningItem[]>([]);
  const limit = blobUploads ? maxBytes : DIRECT_LIMIT;

  /** Uploads one file; the new source's id, or null (with a message) when it didn't go. */
  async function uploadOne(file: File): Promise<string | null> {
    const ext = "." + (file.name.split(".").pop() ?? "").toLowerCase();
    if (!accept.includes(ext)) {
      toast.error(
        `${file.name}: Billie reads PDF, Word (.docx), Excel (.xlsx), CSV and text files.`,
      );
      return null;
    }
    if (file.size > limit) {
      toast.error(
        `${file.name} is over ${Math.round(limit / 1024 / 1024)} MB. Split it or paste the text instead.`,
      );
      return null;
    }
    setBusy({ name: file.name, pct: 0 });
    try {
      if (backend === "r2" && file.size > DIRECT_LIMIT) {
        const type = file.type || TYPES[ext.slice(1)] || "application/octet-stream";
        const pathname = await putToR2(file, type, (pct) => setBusy({ name: file.name, pct }));
        const r = await registerUploadAction({
          kbId,
          pathname,
          name: file.name,
          size: file.size,
          type,
          store: "r2",
        });
        if (!r.ok) {
          toast.error(r.error);
          return null;
        }
        return r.data?.id ?? null;
      }
      if (backend === "vercel-blob" && file.size > DIRECT_LIMIT) {
        const { upload } = await import("@vercel/blob/client");
        const safe = file.name
          .normalize("NFKD")
          .replace(/[^\w.-]+/g, "-")
          .slice(-120);
        const blob = await upload(`sources/${safe}`, file, {
          access: "private",
          handleUploadUrl: "/api/blob/upload",
          multipart: file.size > 8 * 1024 * 1024,
          contentType: file.type || undefined,
          onUploadProgress: (p) => setBusy({ name: file.name, pct: Math.round(p.percentage) }),
        });
        const r = await registerUploadAction({
          kbId,
          pathname: blob.pathname,
          name: file.name,
          size: file.size,
          type: file.type,
        });
        if (!r.ok) {
          toast.error(r.error);
          return null;
        }
        return r.data?.id ?? null;
      }
      const form = new FormData();
      form.set("kbId", kbId);
      form.set("file", file);
      const r = await uploadFileAction(form);
      if (!r.ok) {
        toast.error(r.error);
        return null;
      }
      return r.data?.id ?? null;
    } catch (err) {
      console.error(err);
      toast.error(
        err instanceof UploadRefused
          ? err.message
          : `${file.name} couldn't be uploaded. Try again.`,
      );
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function take(files: FileList | File[]) {
    const list = Array.from(files);
    if (input.current) input.current.value = "";
    for (const f of list) {
      const sourceId = await uploadOne(f);
      if (sourceId)
        setLearning((prev) => [
          ...prev,
          { sourceId, name: f.name, status: "queued", passages: 0, error: null },
        ]);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {learning.length ? (
        <LearningPanel
          items={learning}
          uploading={busy}
          onChange={setLearning}
          onAddMore={() => {
            setLearning([]);
            input.current?.click();
          }}
        />
      ) : (
        <DropZone
          over={over}
          busy={busy}
          limit={limit}
          onOver={setOver}
          onDrop={(files) => {
            if (!busy) void take(files);
          }}
        />
      )}
      <input
        ref={input}
        id="file-input"
        type="file"
        multiple
        accept={accept.join(",")}
        className="sr-only"
        disabled={!!busy}
        onChange={(e) => e.target.files && void take(e.target.files)}
      />
    </div>
  );
}

function DropZone({
  over,
  busy,
  limit,
  onOver,
  onDrop,
}: {
  over: boolean;
  busy: { name: string; pct: number } | null;
  limit: number;
  onOver: (over: boolean) => void;
  onDrop: (files: FileList) => void;
}) {
  return (
    <label
      htmlFor="file-input"
      onDragOver={(e) => {
        e.preventDefault();
        onOver(true);
      }}
      onDragLeave={() => onOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        onOver(false);
        onDrop(e.dataTransfer.files);
      }}
      className={`flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-[12px] border-2 border-dashed px-4 py-6 text-center ${
        over ? "border-primary bg-accent" : "border-border hover:border-primary/50"
      }`}
    >
      <FileUp className="size-7 text-primary" aria-hidden />
      {busy ? (
        <span className="font-semibold" role="status">
          Uploading {busy.name}
          {busy.pct ? ` (${busy.pct}%)` : "…"}
        </span>
      ) : (
        <>
          <span className="font-semibold">Drop files here, or click to choose</span>
          <span className="text-sm text-muted-foreground">
            PDF, Word (.docx), Excel (.xlsx), CSV or text, up to {Math.round(limit / 1024 / 1024)}{" "}
            MB each. The exhibitor manual is the best place to start.
          </span>
        </>
      )}
    </label>
  );
}

function PasteText({ kbId }: { kbId: string }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const { pending, run } = useRunner();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addTextAction({ kbId, title, body }), {
          done: () => {
            setTitle("");
            setBody("");
          },
        });
      }}
    >
      <Field
        id="text-title"
        label="Title"
        hint="So you can find it later, e.g. Parking and transport"
      >
        <Input
          id="text-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
        />
      </Field>
      <Field id="text-body" label="Text">
        <Textarea
          id="text-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="min-h-44"
          placeholder="Paste from an email, a web page or a document."
          required
        />
      </Field>
      <div>
        <Button type="submit" variant="primary" disabled={pending || !body.trim()}>
          Add text
        </Button>
      </div>
    </form>
  );
}

function TypedAnswer({ kbId }: { kbId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const { pending, run } = useRunner();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addQaAction({ kbId, question, answer }), {
          done: () => {
            setQuestion("");
            setAnswer("");
          },
        });
      }}
    >
      <p className="text-sm text-muted-foreground">
        For things that aren&apos;t written down anywhere, or that the bot keeps getting wrong.
        Typed answers are used ahead of documents.
      </p>
      <Field id="qa-q" label="Question">
        <Input
          id="qa-q"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Can we bring our own forklift?"
          maxLength={300}
          required
        />
      </Field>
      <Field id="qa-a" label="Answer">
        <Textarea
          id="qa-a"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          maxLength={4000}
          required
        />
      </Field>
      <div>
        <Button
          type="submit"
          variant="primary"
          disabled={pending || !question.trim() || !answer.trim()}
        >
          Save answer
        </Button>
      </div>
    </form>
  );
}

/**
 * A website: one page (a FAQ or travel page), or the whole site from its
 * sitemap. Both are read on Billie's own servers, so neither uses Claude.
 */
function Website({ kbId }: { kbId: string }) {
  const [how, setHow] = useState<"page" | "site">("page");
  return (
    <div className="flex flex-col gap-3">
      <Segmented<"page" | "site">
        label="How much of the website"
        value={how}
        onChange={setHow}
        options={[
          {
            value: "page",
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Globe className="size-4" aria-hidden /> One page
              </span>
            ),
          },
          {
            value: "site",
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Earth className="size-4" aria-hidden /> The whole site
              </span>
            ),
          },
        ]}
      />
      {how === "page" ? <WebPage kbId={kbId} /> : <WholeWebsite kbId={kbId} />}
    </div>
  );
}

function WebPage({ kbId }: { kbId: string }) {
  const [url, setUrl] = useState("");
  const [weekly, setWeekly] = useState(true);
  const { pending, run } = useRunner();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addWebAction({ kbId, url, refreshWeekly: weekly }), {
          done: () => setUrl(""),
        });
      }}
    >
      <Field
        id="web-url"
        label="Page address"
        hint="A public page, such as the show's FAQ or travel page. Billie reads just that page."
      >
        <Input
          id="web-url"
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.example-show.co.uk/visit/travel"
          required
        />
      </Field>
      <label className="flex items-center gap-3">
        <Switch
          checked={weekly}
          onCheckedChange={setWeekly}
          aria-label="Read it again every week"
        />
        <span>Read it again every week, so changes to the page are picked up</span>
      </label>
      <div>
        <Button type="submit" variant="primary" disabled={pending || !url.trim()}>
          Add page
        </Button>
      </div>
    </form>
  );
}

function WholeWebsite({ kbId }: { kbId: string }) {
  const [url, setUrl] = useState("");
  const [leaveOut, setLeaveOut] = useState("");
  const [max, setMax] = useState("200");
  const { pending, run } = useRunner();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addWebsiteAction({ kbId, url, leaveOut, maxPages: Number(max) }), {
          done: () => {
            setUrl("");
            setLeaveOut("");
          },
        });
      }}
    >
      <Field
        id="site-url"
        label="Website address"
        hint="The home page, or the sitemap's address. Billie finds the pages from the sitemap (or the home page's links), reads them all, and looks again every week: new pages are added and gone ones taken out."
      >
        <Input
          id="site-url"
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.example-show.co.uk"
          required
        />
      </Field>
      <LeaveOutFields
        id="site-new"
        leaveOut={leaveOut}
        setLeaveOut={setLeaveOut}
        max={max}
        setMax={setMax}
      />
      <div>
        <Button type="submit" variant="primary" disabled={pending || !url.trim() || !Number(max)}>
          Read the website
        </Button>
      </div>
    </form>
  );
}
