"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, BookOpen, MessagesSquare, RotateCcw } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { sampleManual, sampleReply } from "@/lib/chat/sample-manual";

const starters = [
  "Where do I collect my badge?",
  "When can I set up my stand?",
  "How do I book a loading bay?",
];
type Turn = { question: string; reply: ReturnType<typeof sampleReply> };

function Demo() {
  const [history, setHistory] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [reading, setReading] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history, reading]);
  function ask(text: string) {
    const question = text.trim();
    if (!question) return;
    const reply = sampleReply(question);
    setHistory((old) => [...old.slice(-19), { question, reply }]);
    setDraft("");
    input.current?.focus();
  }
  return (
    <>
      <div className="flex items-center justify-between gap-2 text-sm">
        <button
          type="button"
          className="inline-flex min-h-10 cursor-pointer items-center gap-2 font-semibold text-primary hover:underline"
          onClick={() => setReading(!reading)}
        >
          {reading ? <MessagesSquare size={16} aria-hidden /> : <BookOpen size={16} aria-hidden />}
          {reading ? "Back to chat" : "Browse sample manual"}
        </button>
        {!reading && history.length > 0 && (
          <button
            type="button"
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-muted-foreground hover:text-foreground"
            onClick={() => {
              setHistory([]);
              setDraft("");
              input.current?.focus();
            }}
          >
            <RotateCcw size={14} aria-hidden />
            Reset
          </button>
        )}
      </div>
      {reading ? (
        <div
          className="min-h-0 flex-1 overflow-y-auto rounded-xl bg-muted px-4"
          tabIndex={0}
          role="region"
          aria-label="Sample Expo exhibitor manual"
        >
          {sampleManual.map(([heading, , text], i) => (
            <section key={heading} className="border-b py-4 last:border-none">
              <h3 className="text-sm">
                {heading} · p. {i + 1}
              </h3>
              <p className="mt-2 text-sm leading-relaxed">{text}</p>
            </section>
          ))}
        </div>
      ) : (
        <>
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl bg-muted p-3 [overflow-wrap:anywhere]"
            ref={log}
            role="log"
            aria-label="Sample conversation"
            tabIndex={0}
          >
            <div className="max-w-[94%] rounded-2xl rounded-tl-sm bg-card p-3 shadow-xs">
              <p className="mb-1 font-bold">Billie</p>
              <p>Hi! What would you like to know about exhibiting at Sample Expo?</p>
            </div>
            {!history.length && (
              <div className="mt-4 flex flex-col items-start gap-2">
                {starters.map((q) => (
                  <button
                    type="button"
                    key={q}
                    onClick={() => ask(q)}
                    className="min-h-10 cursor-pointer rounded-2xl border border-primary/25 bg-card px-3 py-2 text-left text-sm font-medium text-primary hover:border-primary"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {history.map(({ question, reply }, i) => (
              <div key={i} className="mt-4 space-y-3">
                <p className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-sm bg-primary px-4 py-2.5 text-primary-foreground">
                  {question}
                </p>
                <div className="max-w-[94%] rounded-2xl rounded-tl-sm bg-card p-3 shadow-xs">
                  <p className="mb-1 font-bold">Billie</p>
                  <p>{reply.answer}</p>
                  {reply.source && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <BookOpen size={14} aria-hidden />
                      {reply.source}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <input
              ref={input}
              aria-label="Ask Billie a question"
              maxLength={300}
              autoComplete="off"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about Sample Expo…"
              className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-base"
            />
            <button
              type="submit"
              aria-label="Send question"
              disabled={!draft.trim()}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl bg-primary text-primary-foreground disabled:cursor-default disabled:opacity-50"
            >
              <ArrowUp size={21} aria-hidden />
            </button>
          </form>
        </>
      )}
    </>
  );
}

export function SampleChat() {
  return (
    <Dialog>
      <DialogTrigger className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-input bg-card px-5 text-sm font-semibold shadow-xs hover:bg-accent">
        <MessagesSquare size={17} aria-hidden />
        Try a sample chat
      </DialogTrigger>
      <DialogContent
        title="Ask Billie"
        description="This demo uses a fictional exhibitor manual. Your questions stay in this browser."
        className="h-[min(90dvh,610px)] max-h-[90dvh] max-w-[510px] gap-2.5 p-4 sm:p-5"
      >
        <Demo />
      </DialogContent>
    </Dialog>
  );
}
