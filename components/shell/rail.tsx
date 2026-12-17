"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Users,
  Home,
  Menu,
  X,
  MessagesSquare,
  Inbox,
  LogOut,
  Mail,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { NavCounts } from "@/lib/shell";

type Item = {
  href: string;
  label: string;
  icon: React.ElementType;
  count?: keyof NavCounts;
  show: boolean;
};

export function Rail({
  name,
  roleLabel,
  counts,
  access,
  signOut,
}: {
  name: string;
  roleLabel: string;
  counts: NavCounts;
  access: { bots: boolean; knowledge: boolean; reports: boolean; settings: boolean };
  signOut: () => Promise<void>;
}) {
  const path = usePathname();
  const team = useSearchParams().get("tab") === "team" && path === "/settings";
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const items: Item[] = [
    { href: "/", label: "Home", icon: Home, show: true },
    {
      href: "/knowledge",
      label: "Knowledge",
      icon: BookOpen,
      count: "gaps",
      show: access.knowledge,
    },
    { href: "/try", label: "Try a bot", icon: MessagesSquare, show: access.bots },
    { href: "/inbox", label: "Inbox", icon: Inbox, count: "inbox", show: true },
    { href: "/requests", label: "Requests", icon: ClipboardList, count: "requests", show: true },
    { href: "/emails", label: "Emails", icon: Mail, count: "emails", show: true },
    { href: "/reports", label: "Reports", icon: BarChart3, show: access.reports },
    { href: "/settings?tab=team", label: "Team", icon: Users, show: access.settings },
    { href: "/settings", label: "Settings", icon: Settings, show: access.settings },
  ];
  const active = (href: string) =>
    team
      ? href === "/settings?tab=team"
      : href === "/"
        ? path === "/" || path.startsWith("/bots")
        : path.startsWith(href);

  const sections = [
    { title: "Workspace", links: items.slice(0, 3) },
    { title: "Conversations", links: items.slice(3, 6) },
    { title: "Management", links: items.slice(6) },
  ];
  const waiting = items.reduce((total, i) => total + (i.show && i.count ? counts[i.count] : 0), 0);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <nav
      aria-label="Main"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      className="workspace-nav bg-[#103e38] text-white lg:sticky lg:top-0 lg:h-dvh lg:self-start lg:overflow-y-auto"
    >
      <div className="flex items-center justify-between px-5 py-3 lg:px-7 lg:pt-7 lg:pb-6">
        <Link href="/" onClick={() => setOpen(false)} className="flex items-center gap-3">
          <span className="brand-mark" aria-hidden />
          <span className="brand-word">Billie</span>
        </Link>
        <button
          type="button"
          ref={toggle}
          aria-controls="workspace-links"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-10 items-center gap-2 rounded-xl border border-white/25 px-3 text-sm font-semibold hover:bg-white/10 lg:hidden"
        >
          {!open && waiting > 0 && (
            <span className="rounded-full bg-signal px-1.5 text-xs text-signal-foreground">
              {waiting}
            </span>
          )}
          {open ? "Close" : "Menu"}
          {open ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
        </button>
      </div>
      <div
        id="workspace-links"
        className={cn("flex-1 flex-col gap-5 px-4 pb-4 lg:flex lg:gap-6", open ? "flex" : "hidden")}
      >
        {sections.map(
          (section) =>
            section.links.some((i) => i.show) && (
              <section key={section.title}>
                <h2 className="mb-2 px-3 text-[11px] font-semibold tracking-[0.13em] text-[#a4c9c0] uppercase">
                  {section.title}
                </h2>
                <ul className="grid gap-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-1">
                  {section.links
                    .filter((i) => i.show)
                    .map((i) => {
                      const n = i.count ? counts[i.count] : 0;
                      const on = active(i.href);
                      return (
                        <li key={i.href}>
                          <Link
                            href={i.href}
                            onClick={() => setOpen(false)}
                            aria-current={on ? "page" : undefined}
                            className={cn(
                              "flex min-h-11 items-center gap-2 rounded-[10px] px-2.5 text-[0.91rem] font-medium transition-colors lg:gap-3 lg:px-3",
                              on
                                ? "bg-[#d2f6e8] font-bold text-[#0a443b]"
                                : "text-[#e5f3ef] hover:bg-white/10",
                            )}
                          >
                            <i.icon
                              className="size-[18px] shrink-0"
                              strokeWidth={1.8}
                              aria-hidden
                            />
                            {i.label}
                            {n > 0 && (
                              <span
                                className="ml-auto rounded-full bg-signal px-1.5 text-xs leading-5 font-bold text-signal-foreground tabular-nums"
                                aria-label={`${n} waiting`}
                              >
                                {n}
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                </ul>
              </section>
            ),
        )}
        <div className="mt-auto flex items-center gap-3 border-t border-white/15 px-1 pt-4">
          <span
            aria-hidden
            className="grid size-9 shrink-0 place-items-center rounded-full bg-[#32635b] text-sm font-bold"
          >
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="text-xs text-[#b1d4cb]">{roleLabel}</p>
          </div>
          <form action={signOut}>
            <button
              type="submit"
              title="Sign out"
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm hover:bg-white/10"
            >
              <LogOut size={18} aria-hidden />
              <span className="lg:sr-only">Sign out</span>
            </button>
          </form>
        </div>
      </div>
    </nav>
  );
}
