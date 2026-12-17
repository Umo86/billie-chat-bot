"use client";

import { useActionState } from "react";
import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Note } from "@/components/ui/bits";
import type { ActionResult } from "@/lib/actions/result";

type FormAction = (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;

/** After a failed attempt React clears the form; this puts back what was typed. */
function typed(state: ActionResult | null, key: string): string | undefined {
  return state && !state.ok ? state.values?.[key] : undefined;
}

function Shell({
  title,
  lede,
  children,
}: {
  title: string;
  lede: string;
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-dvh bg-card md:grid-cols-2">
      <div
        className="relative min-h-[clamp(145px,24svh,225px)] bg-[#11233f] bg-cover bg-[center_65%] md:min-h-full"
        style={{ backgroundImage: "url(/exhibition.webp)" }}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-[#081935]/90 via-transparent to-transparent md:h-80" />
        <div className="absolute top-6 left-6 md:top-12 md:left-12">
          <Brand />
        </div>
      </div>
      <div className="flex items-center justify-center px-6 py-10 lg:px-12">
        <div className="w-full max-w-[388px]">
          <h1 className="text-[2rem] tracking-[-.035em]">{title}</h1>
          <p className="mt-1.5 text-muted-foreground">{lede}</p>
          <div className="mt-5">{children}</div>
        </div>
      </div>
    </main>
  );
}

export function SignInForm({
  action,
  notice,
  problem,
}: {
  action: FormAction;
  notice?: string;
  problem?: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <Shell title="Sign in" lede="Manage your event chatbots, manuals and conversations.">
      <form action={formAction} className="flex flex-col gap-4">
        {problem ? <Note tone="warn">{problem}</Note> : null}
        {notice ? <Note tone="good">{notice}</Note> : null}
        <Field id="email" label="Email">
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            placeholder="you@company.com"
            defaultValue={typed(state, "email")}
          />
        </Field>
        <Field id="password" label="Password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        {state && !state.ok ? <Note tone="bad">{state.error}</Note> : null}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
        <p className="text-sm">
          <Link href="/forgot-password" className="font-semibold text-primary hover:underline">
            Forgot your password?
          </Link>
        </p>
      </form>
    </Shell>
  );
}

export function SetUpForm({
  action,
  askCode,
  problem,
}: {
  action: FormAction;
  askCode: boolean;
  problem: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <Shell
      title="Set up Billie"
      lede="Create the first account. It will be an admin, and can invite the rest of the team."
    >
      {problem ? <Note tone="warn">{problem}</Note> : null}
      <form action={formAction} className="mt-4 flex flex-col gap-4">
        <Field id="name" label="Your name">
          <Input
            id="name"
            name="name"
            autoComplete="name"
            required
            placeholder="e.g. Umit Bozdag"
            defaultValue={typed(state, "name")}
          />
        </Field>
        <Field
          id="email"
          label="Work email"
          hint="The address set as FIRST_ADMIN_EMAIL when Billie was deployed."
        >
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            defaultValue={typed(state, "email") ?? ""}
          />
        </Field>
        <Field id="password" label="Password" hint="At least 10 characters.">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
          />
        </Field>
        {askCode ? (
          <Field
            id="code"
            label="Set-up code"
            hint="The CRON_SECRET value added in Vercel. It proves you're the person who deployed Billie."
          >
            <Input id="code" name="code" type="password" autoComplete="off" required />
          </Field>
        ) : null}
        {state && !state.ok ? <Note tone="bad">{state.error}</Note> : null}
        <Button type="submit" variant="primary" disabled={pending || Boolean(problem)}>
          {pending ? "Setting up…" : "Create account"}
        </Button>
      </form>
    </Shell>
  );
}

export function InviteForm({
  action,
  token,
  name,
  email,
}: {
  action: FormAction;
  token: string;
  name: string;
  email: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <Shell
      title={`Welcome, ${name.split(" ")[0]}`}
      lede={`Choose a password for ${email}. If you've signed in to Billie before, use that password.`}
    >
      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <Field id="name" label="Your name">
          <Input
            id="name"
            name="name"
            autoComplete="name"
            defaultValue={typed(state, "name") ?? name}
            required
          />
        </Field>
        <Field id="password" label="Password" hint="At least 10 characters.">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
          />
        </Field>
        <Field id="confirm" label="Type it again">
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
          />
        </Field>
        {state && !state.ok ? <Note tone="bad">{state.error}</Note> : null}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save password and sign in"}
        </Button>
      </form>
    </Shell>
  );
}

export function ForgotForm({ action }: { action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <Shell
      title="Choose a new password"
      lede="Enter your work email. We'll send a link to choose a new password."
    >
      {state?.ok ? (
        <div className="flex flex-col gap-4">
          <Note tone="good">{state.message}</Note>
          <Button asChild>
            <Link href="/login">Back to sign in</Link>
          </Button>
        </div>
      ) : (
        <form action={formAction} className="flex flex-col gap-4">
          <Field id="email" label="Email">
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              defaultValue={typed(state, "email")}
            />
          </Field>
          {state && !state.ok ? <Note tone="bad">{state.error}</Note> : null}
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Sending…" : "Send the link"}
          </Button>
          <p className="text-sm">
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </Shell>
  );
}

export function ResetForm({ action, token }: { action: FormAction; token: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <Shell title="Choose a new password" lede="At least 10 characters.">
      <form action={formAction} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token} />
        <Field id="password" label="New password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
          />
        </Field>
        <Field id="confirm" label="Type it again">
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
          />
        </Field>
        {state && !state.ok ? <Note tone="bad">{state.error}</Note> : null}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save new password"}
        </Button>
      </form>
    </Shell>
  );
}

export function LinkProblem({ message }: { message: string }) {
  return (
    <Shell title="This link doesn't work" lede={message}>
      <Button asChild variant="primary">
        <Link href="/login">Go to sign in</Link>
      </Button>
    </Shell>
  );
}
