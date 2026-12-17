"use client";

import { useState } from "react";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, Note, Panel } from "@/components/ui/bits";
import { Field, Input, Select } from "@/components/ui/form";
import { CopyButton } from "@/components/ui/copy-button";
import { useRunner } from "@/components/ui/use-runner";
import {
  assignMemberBotsAction,
  changeRoleAction,
  inviteAction,
  revokeInviteAction,
  suspendAction,
} from "@/app/actions/settings";

import { ROLE_HELP, roleWorksOnEveryBot, type Role } from "@/lib/authz";

export function Team({
  initialBot,
  me,
  members,
  invitations,
  bots,
}: {
  initialBot?: string;
  me: string;
  members: {
    id: string;
    name: string;
    email: string;
    role: Role;
    status: "active" | "suspended";
    linked: boolean;
    /** Works on every bot (admins). */
    everyBot: boolean;
    /** The bots they work on, by name. */
    assigned: { id: string; name: string }[];
  }[];
  invitations: { id: string; email: string; name: string; role: Role; expiresAt: string }[];
  bots: { id: string; name: string }[];
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("agent");
  const [botIds, setBotIds] = useState<string[]>(initialBot ? [initialBot] : []);
  const [link, setLink] = useState<{ link: string; emailed: boolean } | null>(null);
  const [person, setPerson] = useState("");
  const [assignedBot, setAssignedBot] = useState("");
  const matchingMembers = members.filter(
    (m) =>
      [m.name, m.email].some((value) =>
        value.toLowerCase().includes(person.trim().toLowerCase()),
      ) &&
      (!assignedBot ||
        (assignedBot === "none"
          ? !m.everyBot && !m.assigned.length
          : m.everyBot || m.assigned.some((b) => b.id === assignedBot))),
  );
  const invite = useRunner();
  const act = useRunner();
  // Admins work on every bot; editors and agents only on the bots they're given.
  const pickBots = !roleWorksOnEveryBot(role);

  return (
    <div className="flex flex-col gap-4">
      <Panel className="flex flex-col gap-3">
        <h2 id="add-user" className="scroll-mt-4 text-[1.05rem]">
          Add user
        </h2>
        <p className="text-sm text-muted-foreground">
          Agents answer live chats and follow up on enquiries for their assigned bots. Editors can
          also manage those bots. Admins have full access. Each person sets their own password
          through a private invitation.
        </p>
        <form
          id="invite-user"
          className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_160px]"
          onSubmit={(e) => {
            e.preventDefault();
            setLink(null);
            invite.run(() => inviteAction({ email, name, role, botIds: pickBots ? botIds : [] }), {
              done: (d) => {
                if (!d) return;
                setLink(d);
                setEmail("");
                setName("");
                setRole("agent");
                setBotIds([]);
                toast.success(
                  d.emailed ? "Invitation emailed." : "Invitation ready. Copy the link below.",
                );
              },
            });
          }}
        >
          <Field id="inv-email" label="Work email">
            <Input
              id="inv-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <Field id="inv-name" label="Name">
            <Input
              id="inv-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
            />
          </Field>
          <Field id="inv-role" label="Role">
            <Select id="inv-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="agent">Agent</option>
              <option value="editor">Editor</option>
              <option value="admin">Admin</option>
            </Select>
          </Field>
        </form>
        <p className="text-sm text-muted-foreground">{ROLE_HELP[role]}</p>
        {pickBots && bots.length ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-[0.9rem] font-semibold">Bots they&apos;ll work on</legend>
            <div className="flex flex-wrap gap-2">
              {bots.map((b) => {
                const on = botIds.includes(b.id);
                return (
                  <label
                    key={b.id}
                    className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-accent"
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--color-primary)]"
                      checked={on}
                      onChange={() =>
                        setBotIds((l) => (on ? l.filter((x) => x !== b.id) : [...l, b.id]))
                      }
                    />
                    {b.name}
                  </label>
                );
              })}
            </div>
            <p className="text-sm text-muted-foreground">
              You can change these assignments under Team members after they join.
            </p>
          </fieldset>
        ) : null}
        <Button
          className="self-start"
          type="submit"
          form="invite-user"
          variant="primary"
          disabled={invite.pending}
        >
          <UserPlus /> {invite.pending ? "Inviting…" : "Invite"}
        </Button>
        {link ? (
          <Note tone="good">
            <p className="font-semibold">
              {link.emailed
                ? "We've emailed them this link."
                : "Share this private link only with the invited person at their email address."}{" "}
              It works once, for 7 days.
              {/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(link.link) &&
                " This preview link works only on this computer. Wait for deployment before inviting colleagues."}
            </p>
            <p id="invite-link" className="mt-1 break-all font-mono text-[0.85rem]">
              {link.link}
            </p>
            <CopyButton
              className="mt-2"
              text={link.link}
              label="Copy link"
              selectId="invite-link"
            />
          </Note>
        ) : null}
      </Panel>

      <Panel className="p-0 sm:p-0">
        <h2 className="px-4 pt-4 text-[1.05rem] sm:px-5">Team members</h2>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 sm:px-5">
          <Input
            aria-label="Search team"
            type="search"
            className="min-w-0 flex-1 basis-48"
            placeholder="Search by name or email"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
          />
          <Select
            aria-label="Filter team by bot"
            className="w-auto max-w-full"
            value={assignedBot}
            onChange={(e) => setAssignedBot(e.target.value)}
          >
            <option value="">All team members</option>
            <option value="none">No bots assigned</option>
            {bots.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <span role="status" className="text-sm text-muted-foreground">
            {matchingMembers.length} of {members.length}
          </span>
        </div>
        {assignedBot && assignedBot !== "none" && (
          <p className="px-4 pb-2 text-sm text-muted-foreground sm:px-5">
            Admins work on every bot. Suspended members cannot sign in.
          </p>
        )}
        {!matchingMembers.length && (
          <p className="p-4 text-sm">No team members match these filters.</p>
        )}
        <ul className="mt-2 divide-y divide-border" aria-label="Team members">
          {matchingMembers.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5"
              data-testid="member-row"
            >
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-semibold">
                  {m.name}{" "}
                  {m.id === me ? (
                    <span className="text-sm font-normal text-muted-foreground">(you)</span>
                  ) : null}
                </p>
                <p className="break-all text-sm text-muted-foreground">{m.email}</p>
                <p className="text-sm text-muted-foreground" data-testid="member-bots">
                  {m.everyBot
                    ? "Works on every bot"
                    : m.assigned.length
                      ? `Works on ${m.assigned.map((b) => b.name).join(", ")}`
                      : "No bots assigned"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {m.status === "suspended" ? <Chip tone="bad">Suspended</Chip> : null}
                {!m.linked ? <Chip tone="warn">No sign-in yet</Chip> : null}
                <Select
                  aria-label={`Role for ${m.name}`}
                  value={m.role}
                  disabled={m.id === me || act.pending}
                  onChange={(e) =>
                    act.run(() => changeRoleAction({ userId: m.id, role: e.target.value }))
                  }
                  className="w-32"
                >
                  <option value="admin">Admin</option>
                  <option value="editor">Editor</option>
                  <option value="agent">Agent</option>
                </Select>
                {m.id !== me ? (
                  <Button
                    size="sm"
                    variant={m.status === "active" ? "danger" : "default"}
                    disabled={act.pending}
                    onClick={() =>
                      act.run(() =>
                        suspendAction({ userId: m.id, suspended: m.status === "active" }),
                      )
                    }
                  >
                    {m.status === "active" ? "Suspend" : "Reactivate"}
                  </Button>
                ) : null}
              </div>
              {!m.everyBot && m.status === "active" && bots.length > 0 && (
                <Assignment
                  key={JSON.stringify(m.assigned)}
                  userId={m.id}
                  name={m.name}
                  bots={bots}
                  previous={m.assigned.map((b) => b.id)}
                />
              )}
            </li>
          ))}
        </ul>
      </Panel>

      {invitations.length ? (
        <Panel className="flex flex-col gap-2">
          <h2 className="text-[1.05rem]">Waiting to join</h2>
          <ul className="divide-y divide-border">
            {invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="min-w-0">
                  <span className="font-semibold">{i.name}</span>{" "}
                  <span className="break-all text-sm text-muted-foreground">
                    {i.email} · {i.role} · link expires{" "}
                    {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(
                      new Date(i.expiresAt),
                    )}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={act.pending}
                  onClick={() =>
                    act.run(() => revokeInviteAction({ id: i.id }), { done: () => setLink(null) })
                  }
                >
                  Cancel invitation
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}

function Assignment({
  userId,
  name,
  bots,
  previous,
}: {
  userId: string;
  name: string;
  bots: { id: string; name: string }[];
  previous: string[];
}) {
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(previous);
  const { run, pending } = useRunner();
  if (!editing)
    return (
      <Button size="sm" onClick={() => setEditing(true)}>
        Assign bots
      </Button>
    );
  return (
    <fieldset className="basis-full rounded-xl border bg-muted/40 p-4" disabled={pending}>
      <legend className="px-1 text-sm font-semibold">Assign bots to {name}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {bots.map((b) => (
          <label
            key={b.id}
            className="flex cursor-pointer items-center gap-2 rounded-lg border bg-card p-3 text-sm has-checked:border-primary has-checked:bg-accent"
          >
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={selected.includes(b.id)}
              onChange={(e) =>
                setSelected(
                  e.target.checked ? [...selected, b.id] : selected.filter((id) => id !== b.id),
                )
              }
            />
            {b.name}
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          onClick={() =>
            run(() => assignMemberBotsAction({ userId, previous, botIds: selected }), {
              done: () => setEditing(false),
            })
          }
        >
          Save assignments
        </Button>
        <Button
          size="sm"
          onClick={() => {
            setSelected(previous);
            setEditing(false);
          }}
        >
          Cancel
        </Button>
        <span className="text-sm text-muted-foreground">
          {selected.length ? selected.length + " selected" : "No bot access"}
        </span>
      </div>
    </fieldset>
  );
}
