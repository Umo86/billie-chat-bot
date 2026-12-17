import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, EmptyState, PageHeader } from "@/components/ui/bits";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { requireActor } from "@/lib/auth/actor";
import { myBotIds } from "@/lib/auth/bots";
import { botCards } from "@/lib/bots/queries";
import { can } from "@/lib/authz";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Try a bot" };

/**
 * Try any bot, draft or live, exactly as a visitor sees it: the real chat
 * frame in a private preview. Test chats are marked and kept out of reports.
 */
export default async function TryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await requireActor("bots.view");
  // Only the bots this person works on.
  const bots = await botCards(await myBotIds(actor));
  const { bot: wanted } = await searchParams;
  const bot = bots.find((b) => b.slug === wanted) ?? bots[0];

  if (!bot)
    return (
      <>
        <PageHeader title="Try a bot" />
        <EmptyState
          title="No bots yet"
          action={
            <Button asChild variant="primary">
              <Link href="/bots/new">
                <Plus /> New bot
              </Link>
            </Button>
          }
        >
          Create a bot first, then try it here exactly as visitors will see it.
        </EmptyState>
      </>
    );

  return (
    <>
      <PageHeader
        title="Try a bot"
        lede="Preview the visitor experience. Test chats stay out of reports."
      />
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,2fr)_minmax(360px,3fr)]">
        <div className="flex flex-col gap-4">
          <nav aria-label="Bots" className="grid gap-2">
            {bots.map((b) => (
              <Link
                key={b.id}
                href={`/try?bot=${b.slug}`}
                aria-current={b.id === bot.id ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-xl border border-border bg-card p-3 font-semibold hover:border-primary/50",
                  b.id === bot.id && "border-primary bg-accent",
                )}
              >
                <BotAvatar name={b.name} color={b.color} avatarUrl={b.avatarUrl} size={28} />
                <span className="mr-auto [overflow-wrap:anywhere]">{b.name}</span>
                <Chip tone={b.status === "live" ? "good" : "neutral"}>
                  {b.status === "live" ? "Live" : "Draft"}
                </Chip>
              </Link>
            ))}
          </nav>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href={"/bots/" + bot.id}>Edit bot</Link>
            </Button>
            <Button asChild size="sm">
              <Link href={"/bots/" + bot.id + "?step=test"}>Test questions</Link>
            </Button>
            {can(actor, "team.manage") && (
              <Button asChild size="sm">
                <Link href={"/bots/" + bot.id + "?step=people"}>Manage access</Link>
              </Button>
            )}
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          <iframe
            key={bot.slug}
            src={`/embed/${bot.slug}?try=1`}
            title={`Chat with ${bot.name}`}
            className="block h-[clamp(420px,72dvh,760px)] w-full border-0"
          />
        </div>
      </div>
    </>
  );
}
