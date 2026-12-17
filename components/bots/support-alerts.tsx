"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveSupportAlertsAction } from "@/app/actions/bots";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { useRunner } from "@/components/ui/use-runner";
import type { BotRules } from "@/lib/types";

export function SupportAlerts({
  botId,
  botName,
  initial,
  people,
  compact = false,
}: {
  botId: string;
  botName: string;
  initial?: BotRules["supportAlerts"];
  people?: { id: string; name: string; email: string }[];
  compact?: boolean;
}) {
  const [emails, setEmails] = useState(initial?.emails.join(", ") ?? "");
  const [owner, setOwner] = useState(initial?.ownerId ?? "");
  const router = useRouter();
  const { run, pending } = useRunner();
  return (
    <details
      open={!compact}
      className="rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-sm"
    >
      <summary className="cursor-pointer font-semibold">Email alerts for {botName}</summary>
      <form
        className="mt-3 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              saveSupportAlertsAction({
                botId,
                emails,
                ...(people ? { ownerId: owner || null } : {}),
              }),
            { done: () => router.refresh() },
          );
        }}
      >
        {people && (
          <label className="grid gap-1 font-medium">
            Lead support agent
            <select
              className="w-full min-w-0 rounded-lg border bg-background p-2"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
            >
              <option value="">Automatic — bot team, or admins if no team</option>
              {owner && !people.some((p) => p.id === owner) && (
                <option value={owner} disabled>
                  Unavailable — choose another agent
                </option>
              )}
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.email})
                </option>
              ))}
            </select>
            <span className="font-normal text-muted-foreground">
              Topic assignments take priority over the lead agent.
            </span>
          </label>
        )}
        <label className="grid gap-1 font-medium">
          Additional email recipients
          <Input
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder="colleague@example.com, team@example.com"
            maxLength={6000}
            disabled={pending}
          />
        </label>
        <p className="text-muted-foreground">
          These people also receive alerts for new live chats and follow-ups on this bot. Each email
          contains a private Inbox link. Only staff with access can see the enquiry. Separate
          addresses with commas.
        </p>
        <Button className="justify-self-start" type="submit" variant="primary" disabled={pending}>
          Save email alerts
        </Button>
      </form>
    </details>
  );
}
