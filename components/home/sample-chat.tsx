"use client";
import { useState } from "react";
import { BookOpen, MessagesSquare } from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";

const examples = [
  {
    question: "Where do I collect my badge?",
    answer:
      "Pick up your exhibitor badge at the registration desk inside the North Entrance. Bring your confirmation email.",
    section: "Registration",
    page: 4,
  },
  {
    question: "When can I set up my stand?",
    answer:
      "The hall opens for build-up on Thursday from 8am to 6pm. Please finish setting up by 6pm.",
    section: "Build-up",
    page: 7,
  },
  {
    question: "How do I book a loading bay?",
    answer:
      "Choose a 30-minute delivery slot in the exhibitor portal. Give the booking reference to your driver before they arrive.",
    section: "Deliveries",
    page: 9,
  },
];

export function SampleChat() {
  const [selected, setSelected] = useState(0);
  const example = examples[selected];
  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) setSelected(0);
      }}
    >
      <DialogTrigger className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-input bg-card px-5 text-sm font-semibold shadow-xs hover:bg-accent">
        <MessagesSquare size={17} aria-hidden />
        Try a sample chat
      </DialogTrigger>
      <DialogContent
        title="Ask Billie"
        description="Choose a question to see a reply from a sample exhibitor manual."
        className="max-w-[490px]"
      >
        <div className="flex flex-col gap-2">
          {examples.map(({ question }, i) => (
            <button
              key={question}
              type="button"
              aria-pressed={selected === i}
              onClick={() => setSelected(i)}
              className="min-h-11 cursor-pointer rounded-xl border px-4 py-2.5 text-left text-sm font-medium hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {question}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true" className="rounded-xl bg-muted p-4">
          <p className="mb-1 font-bold">Billie</p>
          <p className="leading-relaxed">{example.answer}</p>
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <BookOpen size={16} aria-hidden />
            Sample manual · {example.section} · p. {example.page}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
