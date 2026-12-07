import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { container } from "./styles";

export function LandingHeader() {
  return (
    <header className={`${container} relative z-10 flex h-[72px] items-center justify-between gap-4 lg:h-[76px]`}>
      <Link href="/" aria-label="Latch home" className="-m-1 rounded-lg p-1">
        <Wordmark />
      </Link>
      <nav aria-label="Main" className="flex items-center gap-1.5 sm:gap-3">
        <Link
          href="/learn"
          className="rounded-full px-3 py-2 text-[15px] font-medium text-ink-2 transition-colors hover:bg-paper hover:text-ink"
        >
          Learn
        </Link>
        <Link
          href="/app"
          className="press inline-flex h-10 items-center rounded-full bg-forest px-[18px] text-[15px] font-semibold text-mint shadow-held hover:bg-forest-hover"
        >
          Open app
        </Link>
      </nav>
    </header>
  );
}
