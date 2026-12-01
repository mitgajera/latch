import Link from "next/link";
import { LogoMark } from "@/components/logo";

// Placeholder front door until the landing page lands: it keeps "/" useful and points to the app.
export default function Landing() {
  return (
    <main className="flex min-h-full flex-1 flex-col items-start justify-center gap-6 px-5 py-16 lg:px-14">
      <span className="flex items-center gap-2.5 font-display text-[22px] font-semibold tracking-[-0.035em]">
        <LogoMark />
        latch
      </span>
      <h1 className="max-w-[760px] font-display text-[48px] leading-[0.96] font-medium tracking-[-0.04em] sm:text-[64px] lg:text-[88px]">
        Lock the price of your SOL. <span className="text-forest">Keep the SOL.</span>
      </h1>
      <p className="max-w-[520px] text-lg leading-relaxed text-muted">
        Latch holds the dollar value of your SOL steady and lets go the moment you ask.
      </p>
      <Link href="/app" className="rounded-full bg-ink px-6 py-3.5 text-[17px] font-medium text-paper hover:bg-[#26251f]">
        Open the app
      </Link>
    </main>
  );
}
