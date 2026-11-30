import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { container, primaryButton } from "./styles";

export function LandingHeader() {
  return (
    <header className={`${container} flex h-[72px] items-center justify-between gap-4 lg:h-[88px]`}>
      <Link href="/" aria-label="Latch home" className="-m-1 rounded-lg p-1">
        <Wordmark />
      </Link>
      <nav aria-label="Main" className="flex items-center gap-1.5 sm:gap-3">
        <Link
          href="/learn"
          className="rounded-full px-3 py-2 text-[15px] font-medium text-ink-2 transition-colors hover:bg-card hover:text-ink"
        >
          Learn
        </Link>
        <Link href="/app" className={`${primaryButton} h-10 px-[18px] text-[15px]`}>
          Open app
        </Link>
      </nav>
    </header>
  );
}
