import Image from "next/image";
import Link from "next/link";
import { ArrowRight, LogIn } from "lucide-react";
import { Brand } from "@/components/ui/brand";
import { SampleChat } from "./sample-chat";

export function Landing() {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-card focus:p-3"
      >
        Skip to content
      </a>
      <header className="bg-[#11233f] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-5 sm:px-8">
          <Brand />
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold hover:bg-white/10 focus-visible:outline-white"
          >
            Sign in <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-9 px-5 py-10 sm:px-8 sm:py-14 lg:grid-cols-2 lg:gap-16"
      >
        <section>
          <h1 className="max-w-[490px] text-[clamp(2.15rem,4vw,3.2rem)] leading-[1.1] font-bold tracking-[-.045em] text-balance [font-stretch:100%]">
            Turn your event manual into an exhibitor chatbot
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted-foreground">
            Upload your manual and Billie answers questions about badges, deliveries and build-up.
            Each answer points to its source. If Billie can’t find a match, exhibitors can ask your
            team.
          </p>
          <div className="mt-8 flex flex-col gap-3 min-[430px]:flex-row min-[430px]:flex-wrap">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs hover:bg-primary/90"
            >
              Staff sign in <LogIn size={16} aria-hidden />
            </Link>
            <SampleChat />
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            Need staff access? Ask your event organiser for an invitation.
          </p>
        </section>
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl shadow-lg">
          <Image
            src="/exhibition.webp"
            alt="Exhibitors and visitors meeting beneath a glass exhibition hall roof"
            fill
            priority
            unoptimized
            className="object-cover object-[50%_70%]"
          />
        </div>
      </main>
    </div>
  );
}
