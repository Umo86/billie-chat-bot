import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ChatApp } from "@/components/chat/chat-app";
import { botBySlug } from "@/lib/bots/load";
import { publicBot, SLUG } from "@/lib/chat/public";
import { playKeyValid } from "@/lib/chat/playground";

/**
 * A bot's Playground: its chat on a page of its own, for people the team
 * asks to test it. Works for draft bots too; the chats are test chats.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Playground",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PlaygroundPage({
  params,
}: {
  params: Promise<{ slug: string; key: string }>;
}) {
  const { slug, key } = await params;
  const bot = SLUG.test(slug) ? await botBySlug(slug) : null;
  if (!bot || !playKeyValid(bot.id, key)) notFound();
  // Renamed since this link went out: on to its current address.
  if (bot.slug !== slug) redirect(`/play/${bot.slug}/${key}`);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col gap-3 sm:justify-center sm:px-4 sm:py-6">
      <div
        className="mx-4 mt-3 rounded-lg border border-border bg-muted px-4 py-3 text-sm sm:mx-0 sm:mt-0"
        role="note"
      >
        <p className="font-bold">Playground: you&apos;re testing {bot.name}</p>
        <p className="text-muted-foreground">
          {bot.status === "live"
            ? "Ask what a visitor would ask. The team sees these chats as tests."
            : "This bot isn't live yet. Ask what a visitor would ask: the team sees these chats as tests and uses them to improve the answers."}
        </p>
      </div>
      <ChatApp bot={await publicBot(bot)} mode="page" channel="play" pageUrl={null} playKey={key} />
    </main>
  );
}
