import Link from "next/link";
import { ArrowRight, Headset, Phone, Mail } from "lucide-react";
import type { supportQueue } from "@/lib/bots/queries";
import { timeAgo } from "@/lib/time";

export function SupportQueue({
  rows,
  total,
  showEmpty,
}: {
  rows: Awaited<ReturnType<typeof supportQueue>>;
  total: number;
  showEmpty: boolean;
}) {
  if (!rows.length && !showEmpty) return null;
  return (
    <section
      className="overflow-hidden rounded-2xl border bg-card shadow-sm"
      aria-label="Customer support"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#11233f] px-5 py-4 text-white">
        <div className="flex items-center gap-3">
          <Headset size={23} className="text-[#b9ef71]" aria-hidden />
          <h2 className="text-base">Customer support</h2>
          <span className="rounded-full bg-white/15 px-2 text-sm">{total}</span>
        </div>
        <Link
          href="/inbox"
          className="inline-flex items-center gap-2 text-sm font-semibold hover:underline"
        >
          Open Inbox <ArrowRight size={16} />
        </Link>
      </div>
      {!rows.length ? (
        <p className="p-5 text-muted-foreground">
          No chats or follow-ups are waiting. New questions appear here automatically.
        </p>
      ) : (
        <ul className="divide-y">
          {rows.map(({ id, status, name, contact, question, at, owner }) => (
            <li
              key={id}
              className="grid items-center gap-3 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(180px,28%)_auto]"
            >
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span
                    className={
                      status === "waiting"
                        ? "rounded-full bg-[#d5f9e5] px-2.5 py-1 text-[#135640]"
                        : "rounded-full bg-[#e4edff] px-2.5 py-1 text-[#194999]"
                    }
                  >
                    {status === "waiting" ? "Live chat" : "Follow-up"}
                  </span>
                  <span className="break-all">{name}</span>
                  <span className="text-muted-foreground">{timeAgo(at)}</span>
                </div>
                <p className="line-clamp-2 font-semibold [overflow-wrap:anywhere]">
                  {question || "Asked for a person"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {owner ? "Assigned to " + owner : "Team inbox"}
                </p>
              </div>
              <div className="grid gap-1 text-sm [overflow-wrap:anywhere]">
                <p className="font-semibold">
                  {contact.name || "Visitor"}
                  {contact.stand ? " · Stand " + contact.stand : ""}
                </p>
                {contact.email && (
                  <a
                    className="flex items-center gap-2 text-primary hover:underline"
                    href={"mailto:" + encodeURIComponent(contact.email).replace("%40", "@")}
                  >
                    <Mail size={14} className="shrink-0" />
                    {contact.email}
                  </a>
                )}
                {contact.phone && (
                  <a
                    className="flex items-center gap-2 text-primary hover:underline"
                    href={"tel:" + contact.phone.replace(/[^+0-9]/g, "")}
                  >
                    <Phone size={14} />
                    {contact.phone}
                  </a>
                )}
              </div>
              <Link
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:brightness-110"
                href={"/inbox?c=" + id}
              >
                {status === "waiting" ? "Join chat" : "View enquiry"}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
