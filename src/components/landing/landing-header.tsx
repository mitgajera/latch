import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { container, primaryButton } from "./styles";

// Sits on the hero's forest field, so it is set in paper with a mint action.
export function LandingHeader() {
  return (
    <header className={`${container} relative z-10 flex h-[72px] items-center justify-between gap-4 text-paper lg:h-[88px]`}>
      <Link href="/" aria-label="Latch home" className="-m-1 rounded-lg p-1 focus-visible:outline-mint">
        <Wordmark />
      </Link>
      <nav aria-label="Main" className="flex items-center gap-1.5 sm:gap-3">
        <Link
          href="/learn"
          className="rounded-full px-3 py-2 text-[15px] font-medium text-paper/75 transition-colors hover:bg-paper/10 hover:text-paper focus-visible:outline-mint"
        >
          Learn
        </Link>
        <Link
          href="/app"
          className={`${primaryButton} h-10 px-[18px] text-[15px]`}
        >
          Open app
        </Link>
      </nav>
    </header>
  );
}
