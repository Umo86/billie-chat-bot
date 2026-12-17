"use client";

import { useId, useRef, useState } from "react";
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
  signDocumentAction,
  registerUploadAction,
  uploadFileAction,
} from "@/app/actions/knowledge";

type Tab = "file" | "text" | "qa" | "web";

/** Under this size a file goes through the server action; above it, straight to Blob. */
const DIRECT_LIMIT = 4 * 1024 * 1024;

export function AddSource({
  kbId,
  accept,
  maxBytes,
  blobUploads,
  filesOff = false,
}: {
  kbId: string;
  accept: string[];
  maxBytes: number;
  blobUploads: boolean | "supabase";
  /** True when no file storage is set up (Vercel Blob missing on a deployment). */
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
          (Vercel → Storage → Blob), then reload this page. Until then, paste the text or add web
          pages.
        </Note>
      ) : tab === "file" ? (
        <FileDrop kbId={kbId} accept={accept} maxBytes={maxBytes} blobUploads={blobUploads} />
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

function FileDrop({
  kbId,
  accept,
  maxBytes,
  blobUploads,
}: {
  kbId: string;
  accept: string[];
  maxBytes: number;
  blobUploads: boolean | "supabase";
}) {
  const inputId = useId();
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
      if (blobUploads && file.size > DIRECT_LIMIT) {
        let pathname: string;
        if (blobUploads === "supabase") {
          const ticket = await signDocumentAction({ kbId, name: file.name, type: file.type });
          if (!ticket.ok || !ticket.data) throw new Error("Upload unavailable");
          const response = await fetch(ticket.data.url, {
            method: "PUT",
            body: file,
            credentials: "omit",
            redirect: "error",
            headers: { "Content-Type": file.type || "application/octet-stream" },
          });
          if (!response.ok) throw new Error("Upload failed");
          pathname = ticket.data.pathname;
        } else {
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
          pathname = blob.pathname;
        }
        const r = await registerUploadAction({
          kbId,
          pathname,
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
      toast.error(`${file.name} couldn't be uploaded. Try again.`);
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
          inputId={inputId}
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
        id={inputId}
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
  inputId,
  over,
  busy,
  limit,
  onOver,
  onDrop,
}: {
  inputId: string;
  over: boolean;
  busy: { name: string; pct: number } | null;
  limit: number;
  onOver: (over: boolean) => void;
  onDrop: (files: FileList) => void;
}) {
  return (
    <label
      htmlFor={inputId}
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
            MB each. Once a file is Ready, Billie can quote matching sections in this bot’s replies.
            Only upload information you’re happy to share with attendees.
          </span>
        </>
      )}
    </label>
  );
}

function PasteText({ kbId }: { kbId: string }) {
  const prefix = useId();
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
        id={prefix + "-text-title"}
        label="Title"
        hint="So you can find it later, e.g. Parking and transport"
      >
        <Input
          id={prefix + "-text-title"}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
        />
      </Field>
      <Field id={prefix + "-text-body"} label="Text">
        <Textarea
          id={prefix + "-text-body"}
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
  const prefix = useId();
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
      <Field id={prefix + "-qa-q"} label="Question">
        <Input
          id={prefix + "-qa-q"}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Can we bring our own forklift?"
          maxLength={300}
          required
        />
      </Field>
      <Field id={prefix + "-qa-a"} label="Answer">
        <Textarea
          id={prefix + "-qa-a"}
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
  const prefix = useId();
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
        id={prefix + "-web-url"}
        label="Page address"
        hint="A public page, such as the show's FAQ or travel page. Billie reads just that page."
      >
        <Input
          id={prefix + "-web-url"}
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
  const prefix = useId();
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
        id={prefix + "-site-url"}
        label="Website address"
        hint="The home page, or the sitemap's address. Billie finds the pages from the sitemap (or the home page's links), reads them all, and looks again every week: new pages are added and gone ones taken out."
      >
        <Input
          id={prefix + "-site-url"}
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.example-show.co.uk"
          required
        />
      </Field>
      <LeaveOutFields
        id={prefix + "-site-new"}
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
