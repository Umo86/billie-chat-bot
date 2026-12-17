import type { Metadata } from "next";
import Link from "next/link";
import {
  Inbox,
  Mail,
  CircleHelp,
  Users,
  UserPlus,
  CheckCircle2,
  Code2,
  Pencil,
  Play,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, EmptyState, Note, PageHeader, Panel } from "@/components/ui/bits";
import { BotAvatar } from "@/components/bots/bot-avatar";
import { getActor } from "@/lib/auth/actor";
import { Workspace } from "@/components/shell/workspace";
import { Landing } from "@/components/home/landing";
import { can, worksOnEveryBot } from "@/lib/authz";
import { SupportQueue } from "@/components/inbox/support-queue";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import { botCards, homeCounters, supportQueue } from "@/lib/bots/queries";
import { BOT_TYPES } from "@/lib/bots/defaults";
import { myBotIds } from "@/lib/auth/bots";
import { timeAgo } from "@/lib/time";
import { remindersToCheck } from "@/lib/exhibitors/reminders";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Home" };

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await getActor();
  if (!actor) return <Landing />;
  const params = await searchParams;
  const canBots = can(actor, "bots.view");
  const ids = await myBotIds(actor);
  const [counters, bots, reminders, queue] = await Promise.all([
    homeCounters(ids),
    canBots ? botCards(ids) : Promise.resolve([]),
    can(actor, "reminders.send") ? remindersToCheck(ids) : Promise.resolve([]),
    supportQueue(ids),
  ]);

  const tiles = [
    {
      n: counters.waiting,
      label: "Chats waiting",
      icon: Inbox,
      color: "bg-[#deebff] text-[#184fb5]",
      href: "/inbox",
    },
    {
      n: counters.emails,
      label: "Emails to check",
      icon: Mail,
      color: "bg-[#e6f7ce] text-[#385e0f]",
      href: "/emails",
    },
    ...(canBots
      ? [
          {
            n: counters.gaps,
            label: "Unanswered questions",
            icon: CircleHelp,
            color: "bg-[#e8edf6] text-[#283f65]",
            href: "/knowledge?tab=gaps",
          },
        ]
      : []),
  ];

  return (
    <Workspace>
      <AutoRefresh active every={20000} />
      <PageHeader
        title={canBots ? "Your bots" : `Hello, ${actor.name.split(" ")[0]}`}
        lede={
          canBots
            ? "Manage event chatbots, assign support and follow up on questions."
            : "See live chats and follow-ups for your assigned events. Open the Inbox to reply."
        }
        actions={
          <>
            {can(actor, "team.manage") && (
              <Button asChild>
                <Link href="/settings?tab=team#add-user">
                  <UserPlus />
                  Add user
                </Link>
              </Button>
            )}
            {can(actor, "bots.edit") ? (
              <Button asChild variant="primary">
                <Link href="/bots/new">
                  <Plus /> New bot
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      {params.denied ? (
        <Note tone="warn">
          Your role doesn&apos;t include that page. Ask an admin if you need it.
        </Note>
      ) : null}
      {params.welcome ? (
        <Note tone="good">
          You&apos;re set up. Invite people from Team and choose which bots they can manage.
        </Note>
      ) : null}

      {reminders.length ? (
        <Note tone="warn">
          <p className="font-semibold">Deadline reminders to check</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {reminders.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/bots/${r.botId}/reminders/${r.id}`}
                  className="font-semibold text-primary"
                >
                  {r.deadline}
                </Link>{" "}
                · {r.botName} · {r.count} {r.count === 1 ? "exhibitor" : "exhibitors"}
              </li>
            ))}
          </ul>
        </Note>
      ) : null}

      <div
        className={
          canBots ? "grid min-[520px]:grid-cols-3 gap-3" : "grid min-[450px]:grid-cols-2 gap-3"
        }
      >
        {tiles.map((t) => (
          <Link
            key={t.label}
            href={t.href}
            className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 transition-shadow hover:shadow-md min-[520px]:flex-wrap"
          >
            <span className={"grid size-10 place-items-center rounded-xl " + t.color}>
              <t.icon size={20} aria-hidden />
            </span>
            <span className="font-[family-name:var(--font-display)] text-[1.75rem] font-extrabold tabular-nums">
              {t.n}
            </span>
            <span className="text-sm font-semibold">{t.label}</span>
          </Link>
        ))}
      </div>

      <SupportQueue rows={queue} total={counters.waiting} showEmpty={!canBots} />
      {canBots ? (
        bots.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {bots.map((b) => (
              <Panel
                key={b.id}
                className="flex flex-col gap-4 overflow-hidden rounded-2xl shadow-sm"
                data-testid="bot-card"
              >
                <div
                  className={
                    "bot-summary flex md:min-h-28 items-start gap-3 -mx-4 -mt-4 p-4 sm:-mx-5 sm:-mt-5 sm:p-5 " +
                    (b.status === "live" ? "bot-live" : "bot-draft")
                  }
                >
                  <BotAvatar name={b.name} color={b.color} avatarUrl={b.avatarUrl} size={46} />
                  <div className="min-w-0">
                    <h2 className="text-[1.1rem] [overflow-wrap:anywhere]">{b.name}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Chip tone={b.status === "live" ? "good" : "neutral"}>
                        {b.status === "live" ? "Live" : "Draft"}
                      </Chip>
                      <Chip tone="accent">{BOT_TYPES[b.audience].label}</Chip>
                      {b.showName ? (
                        <span className="text-sm text-muted-foreground">{b.showName}</span>
                      ) : null}
                    </div>
                  </div>
                </div>
                {can(actor, "team.manage") && (
                  <Link
                    href={"/bots/" + b.id + "?step=people"}
                    className="inline-flex items-center gap-2 self-start text-sm font-semibold text-primary hover:underline"
                  >
                    <Users size={16} />
                    Manage access
                  </Link>
                )}
                <dl className="mt-auto grid grid-cols-3 gap-2 border-y border-border py-3">
                  {[
                    [b.chats7d, "Chats · 7 days"],
                    [b.handed7d, "Handovers · 7 days"],
                    [b.passages, "Passages"],
                  ].map(([n, l]) => (
                    <div key={String(l)}>
                      <dt className="sr-only">{l}</dt>
                      <dd className="font-[family-name:var(--font-display)] text-xl font-extrabold tabular-nums">
                        {n}
                      </dd>
                      <dd className="text-sm text-muted-foreground">{l}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-sm text-muted-foreground">
                  {b.lastTestRun?.total
                    ? `Last test: ${b.lastTestRun.passed} of ${b.lastTestRun.total} passed, ${timeAgo(b.lastTestRun.at)}.`
                    : "Not tested yet."}
                </p>
                <div className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-4 md:grid-cols-2 xl:grid-cols-4">
                  <Button asChild size="sm">
                    <Link href={`/bots/${b.id}`}>
                      <Pencil /> Edit
                    </Link>
                  </Button>
                  <Button asChild size="sm">
                    <Link href={`/bots/${b.id}?step=test`}>
                      <CheckCircle2 /> Test
                    </Link>
                  </Button>
                  <Button asChild size="sm">
                    <Link href={`/bots/${b.id}?step=live`}>
                      <Code2 /> Get code
                    </Link>
                  </Button>
                  <Button asChild size="sm">
                    <Link href={`/try?bot=${b.slug}`}>
                      <Play /> Try it
                    </Link>
                  </Button>
                </div>
              </Panel>
            ))}
          </div>
        ) : (
          <EmptyState
            title={worksOnEveryBot(actor) ? "No bots yet" : "You're not on any bots yet"}
            action={
              can(actor, "bots.edit") ? (
                <Button asChild variant="primary">
                  <Link href="/bots/new">
                    <Plus /> New bot
                  </Link>
                </Button>
              ) : null
            }
          >
            {worksOnEveryBot(actor)
              ? "Create one for exhibitors and one for visitors. Each takes about 15 minutes once your documents are ready."
              : "An admin can put you on a bot, on its People step. Or create a new one: you work on the bots you create."}
          </EmptyState>
        )
      ) : null}
    </Workspace>
  );
}
