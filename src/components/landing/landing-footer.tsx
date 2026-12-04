import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { motion } from "./motion";
import { container, primaryButton } from "./styles";

const linkClass = "rounded-md text-[15px] text-forest-soft transition-colors hover:text-paper focus-visible:outline-mint";

// The page closes back on the hero's forest field, with the latched line drawn flat across it once more.
export function LandingFooter() {
  return (
    <footer className={`${motion.night} text-paper`}>
      <div className={`${container} flex flex-col gap-10 pt-24 lg:pt-36`}>
        <p className="max-w-[900px] font-display text-[44px] leading-[0.98] font-medium tracking-[-0.04em] text-balance sm:text-[64px] lg:text-[88px]">
          Keep your SOL. <span className="text-mint">Keep its value.</span>
        </p>
        <Link
          href="/app"
          className={`${primaryButton} h-14 self-start px-7 text-[17px]`}
        >
          Open app
        </Link>
      </div>

      <div aria-hidden="true" className={`relative mt-20 h-6 lg:mt-28 ${motion.closeLine}`}>
        <span className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-mint" />
        <span className="absolute top-1/2 left-[max(1.25rem,calc((100vw-1240px)/2+3rem))] size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-mint ring-4 ring-[#0a2620]" />
      </div>

      <div className={`${container} flex flex-col gap-10 pt-16 pb-12`}>
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="flex flex-col gap-4">
            <Link href="/" aria-label="Latch home" className="-m-1 self-start rounded-lg p-1 focus-visible:outline-mint">
              <Wordmark />
            </Link>
            <p className="text-[14px] text-forest-soft">
              Built on{" "}
              <a href="https://phoenix.trade" target="_blank" rel="noreferrer" className="font-medium text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper focus-visible:outline-mint">
                Phoenix
              </a>
              , on Solana.
            </p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-3">
            <Link href="/learn" className={linkClass}>
              Learn
            </Link>
            <Link href="/app" className={linkClass}>
              Open app
            </Link>
            <a href="https://github.com/mitgajera/latch" target="_blank" rel="noreferrer" className={linkClass}>
              GitHub
            </a>
          </nav>
        </div>

        <p className="max-w-[760px] text-[13px] leading-relaxed text-forest-soft/80">
          Latch is experimental software and has not been audited. A latch holds dollar value, not a guaranteed amount:
          fees, a negative hourly rate and a very large rise in SOL can all reduce what you get back. Not available in
          the United States, Canada or the United Kingdom. Nothing here is financial advice.
        </p>
      </div>
    </footer>
  );
}
