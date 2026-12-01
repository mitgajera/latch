import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { container, primaryButton } from "./styles";

const linkClass = "rounded-md text-[15px] text-ink-2 transition-colors hover:text-ink";

export function LandingFooter() {
  return (
    <footer className="border-t border-line">
      <div className={`${container} flex flex-col gap-12 pt-20 pb-12 lg:pt-28`}>
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <p className="max-w-[640px] font-display text-[34px] leading-[1.02] font-medium tracking-[-0.035em] text-balance sm:text-[44px]">
            Keep your SOL. Keep its value.
          </p>
          <Link href="/app" className={`${primaryButton} h-14 self-start px-7 text-[17px] lg:self-auto`}>
            Open app
          </Link>
        </div>

        <div className="flex flex-col gap-8 border-t border-line pt-10 md:flex-row md:items-start md:justify-between">
          <div className="flex flex-col gap-4">
            <Link href="/" aria-label="Latch home" className="-m-1 self-start rounded-lg p-1">
              <Wordmark />
            </Link>
            <p className="text-[14px] text-muted">
              Built on{" "}
              <a href="https://phoenix.trade" target="_blank" rel="noreferrer" className="font-medium text-ink-2 underline decoration-line underline-offset-4 hover:decoration-ink-2">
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

        <p className="max-w-[760px] text-[13px] leading-relaxed text-muted">
          Latch is experimental software and has not been audited. A latch holds dollar value, not a guaranteed amount:
          fees, a negative hourly rate and a very large rise in SOL can all reduce what you get back. Not available in
          the United States, Canada or the United Kingdom. Nothing here is financial advice.
        </p>
      </div>
    </footer>
  );
}
