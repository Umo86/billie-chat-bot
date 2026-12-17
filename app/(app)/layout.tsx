import { Rail } from "@/components/shell/rail";
import { signOut } from "@/app/actions/auth";
import { requireActor } from "@/lib/auth/actor";
import { can, ROLE_LABEL } from "@/lib/authz";
import { navCounts } from "@/lib/shell";
import { sweepWhileBusy } from "@/lib/jobs/kick";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  const counts = await navCounts(actor);
  await sweepWhileBusy();
  return (
    <div className="billie-workspace min-h-dvh lg:grid lg:grid-cols-[232px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)]">
      <Rail
        name={actor.name}
        roleLabel={ROLE_LABEL[actor.role]}
        counts={counts}
        access={{
          bots: can(actor, "bots.view"),
          knowledge: can(actor, "knowledge.view"),
          reports: can(actor, "reports.view"),
          settings: can(actor, "settings.manage"),
        }}
        signOut={signOut}
      />
      <main
        id="main"
        className="mx-auto flex w-full max-w-[1340px] min-w-0 flex-col gap-5 px-4 pt-5 pb-14 sm:px-6 sm:pt-7 lg:px-8 xl:gap-6 xl:px-10 xl:pt-9"
      >
        {children}
      </main>
    </div>
  );
}
