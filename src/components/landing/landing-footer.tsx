import Link from "next/link";
import { Wordmark } from "@/components/logo";
import { motion } from "./motion";
import { NextMoment } from "./next-moment";
import { container } from "./styles";

const linkClass = "self-start rounded-md text-[15px] text-forest-soft transition-colors hover:text-paper focus-visible:outline-mint";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Home", href: "/app" },
      { label: "Protect", href: "/app/protect" },
      { label: "Earn", href: "/app/earn" },
      { label: "Activity", href: "/app/activity" },
    ],
  },
  {
    title: "Learn",
    links: [
      { label: "How it works", href: "/#how" },
      { label: "Event Shield", href: "/#shields" },
      { label: "Guide", href: "/learn" },
    ],
  },
  {
    title: "Proof",
    links: [
      { label: "Mainnet proof", href: "/proof" },
      { label: "Safety model", href: "/#safe" },
      { label: "Source code", href: "https://github.com/mitgajera/latch" },
    ],
  },
];

// The page closes back on the hero's forest field, with the latched line drawn flat across it once more.
export function LandingFooter() {
  return (
    <footer className={`${motion.night} text-paper`}>
      <NextMoment />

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
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-8 sm:grid-cols-3">
            {COLUMNS.map((column) => (
              <div key={column.title} className="flex flex-col gap-3">
                <h3 className="text-[13px] font-semibold text-paper">{column.title}</h3>
                {column.links.map((link) =>
                  link.href.startsWith("http") ? (
                    <a key={link.label} href={link.href} target="_blank" rel="noreferrer" className={linkClass}>
                      {link.label}
                    </a>
                  ) : (
                    <Link key={link.label} href={link.href} className={linkClass}>
                      {link.label}
                    </Link>
                  ),
                )}
              </div>
            ))}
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
