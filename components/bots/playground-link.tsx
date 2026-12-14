"use client";

import { ExternalLink, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

/** A bot's Playground link: copy it to send to testers, or open it. */
export function PlaygroundLink({
  url,
  id,
  live,
  compact = false,
}: {
  url: string;
  id: string;
  live: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-border bg-muted/50 p-3"
      data-testid="playground-link"
    >
      <div className="flex items-center gap-2 text-sm font-bold">
        <FlaskConical className="size-4" aria-hidden /> Playground
      </div>
      {compact ? null : (
        <p className="text-sm text-muted-foreground">
          Send this link to anyone you want to test the bot. It works{" "}
          {live ? "now" : "even though the bot is still a draft"}, and their chats show in the Inbox
          as tests.
        </p>
      )}
      <code
        id={id}
        className="block min-w-0 truncate rounded-md bg-background px-2 py-1.5 text-xs"
        title={url}
      >
        {url}
      </code>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={url} label="Copy link" selectId={id} />
        <Button asChild size="sm">
          <a href={url} target="_blank" rel="noreferrer">
            <ExternalLink /> Open
          </a>
        </Button>
      </div>
    </div>
  );
}
