import { can } from "@/lib/authz";
import { db } from "@/lib/db/client";
import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/bits";
import { LookForm } from "@/components/bots/look-form";
import { WizardSteps } from "@/components/bots/wizard-steps";
import { requireActor } from "@/lib/auth/actor";

export const metadata: Metadata = { title: "New bot" };

export default async function NewBotPage() {
  const actor = await requireActor("bots.edit");
  const support = can(actor, "team.manage")
    ? await db.query.users.findMany({
        columns: { id: true, fullName: true, email: true, role: true },
        where: (u, { and, eq, ne }) => and(eq(u.status, "active"), ne(u.role, "admin")),
        orderBy: (u, { asc }) => asc(u.fullName),
      })
    : undefined;
  return (
    <>
      <PageHeader
        title="New bot"
        lede="Choose your audience, add event details and assign support. You can invite a new team member in the People step."
      />
      <WizardSteps current="look" />
      <LookForm support={support} />
    </>
  );
}
