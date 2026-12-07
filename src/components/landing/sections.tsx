import type { CSSProperties, ReactNode } from "react";
import { KeyIcon, ShieldIcon } from "@/components/icons";
import { motion } from "./motion";
import { container, sectionTitle } from "./styles";

// The three beats share one line that runs across them: the market wobbling in gray, the latched
// value flat in forest. Each beat draws its own part, in a 400 by 120 box, meeting the next at the
// middle height so the parts join into one line on wide screens.
const MARKET = "#8f8e86";

function BeatLine({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible">
      {children}
    </svg>
  );
}

const stroke = { fill: "none", vectorEffect: "non-scaling-stroke", strokeLinecap: "round", strokeLinejoin: "round" } as const;

function LatchArt() {
  return (
    <>
      <BeatLine>
        <path d="M0 60 C40 34 72 92 116 70 S180 24 214 44 S236 62 240 60" stroke="var(--color-ink)" strokeWidth={1.8} {...stroke} />
        <path d="M240 60 C276 54 296 98 330 86 S380 30 400 60" stroke={MARKET} strokeWidth={1.6} {...stroke} />
        <path d="M240 60 L400 60" stroke="var(--color-forest)" strokeWidth={3.5} {...stroke} />
      </BeatLine>
      <span aria-hidden="true" className="absolute top-1/2 left-[60%] size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-forest ring-4 ring-paper" />
    </>
  );
}

const HOURS = [0, 1, 2, 3, 4, 5, 6, 7];

function EarnArt() {
  return (
    <>
      <BeatLine>
        <path d="M0 60 C30 76 60 96 100 80 S150 22 200 36 S270 104 320 82 S380 46 400 60" stroke={MARKET} strokeWidth={1.6} {...stroke} />
        <path d="M0 60 L400 60" stroke="var(--color-forest)" strokeWidth={3.5} {...stroke} />
      </BeatLine>
      {/* One mark for each hour paid. */}
      {HOURS.map((i) => (
        <span
          key={i}
          aria-hidden="true"
          className={`absolute bottom-1/2 mb-2 h-3.5 w-[3px] -translate-x-1/2 rounded-full bg-live ${motion.beatTick}`}
          style={{ left: `${8 + i * 12}%`, "--i": i } as CSSProperties}
        />
      ))}
    </>
  );
}

function UnlatchArt() {
  return (
    <>
      <BeatLine>
        <path d="M0 60 C30 40 70 30 110 52 S150 72 160 60" stroke={MARKET} strokeWidth={1.6} {...stroke} />
        <path d="M0 60 L160 60" stroke="var(--color-forest)" strokeWidth={3.5} {...stroke} />
        <path d="M160 60 C190 46 214 18 252 30 S318 96 352 70 S390 40 400 46" stroke="var(--color-ink)" strokeWidth={1.8} {...stroke} />
      </BeatLine>
      <span aria-hidden="true" className="absolute top-1/2 left-[40%] size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-forest bg-paper" />
    </>
  );
}

const BEATS = [
  {
    title: "Latch",
    Art: LatchArt,
    body: "Pick how much SOL to lock, in SOL or in dollars. You see the dollar value you lock, worst case first, before you sign. One approval.",
  },
  {
    title: "Earn every hour",
    Art: EarnArt,
    body: "SOL moves, your dollar value stays put. Each hour you earn a little, or pay a little when the rate turns negative.",
  },
  {
    title: "Unlatch any time",
    Art: UnlatchArt,
    body: "One approval brings most of your SOL back right away; a small reserve follows once settlement clears. Same dollars, so fewer SOL if the price went up.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-8 overflow-hidden py-24 lg:py-36">
      <div className={container}>
        <h2 id="how-title" className={`${sectionTitle} max-w-[720px]`}>
          One step in, one step out.
        </h2>
        <p className="mt-5 max-w-[520px] text-[17px] leading-relaxed text-ink-2">
          Your SOL&apos;s dollar value follows the market until you latch, then holds flat in green. Gray is the
          market carrying on without you.
        </p>
      </div>
      {/* On wide screens the three drawings touch, so they read as one line across the page. */}
      <ol className={`${container} mt-14 grid gap-14 md:grid-cols-3 md:gap-0 lg:mt-20`}>
        {BEATS.map(({ title, Art, body }) => (
          <li key={title} className={`flex flex-col gap-8 ${motion.beat}`}>
            <div className={`relative h-[110px] lg:h-[150px] ${motion.beatDraw}`}>
              <Art />
            </div>
            <div className="flex flex-col gap-3 md:pr-10">
              <h3 className="font-display text-[28px] leading-none font-medium tracking-[-0.03em] lg:text-[34px]">{title}</h3>
              <p className="max-w-[380px] text-[16px] leading-relaxed text-ink-2">{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ScaleIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${className}`}>
      <path d="M12 4v16M7 20h10M5 8h14M5 8l-2.5 6a2.5 2.5 0 005 0L5 8zm14 0l-2.5 6a2.5 2.5 0 005 0L19 8z" />
    </svg>
  );
}

function DoorIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${className}`}>
      <path d="M14 4h4a1 1 0 011 1v14a1 1 0 01-1 1h-4M10 16l4-4-4-4M14 12H4" />
    </svg>
  );
}

function NoteIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${className}`}>
      <path d="M12 8v5M12 16.5h.01M10.3 3.9L2.6 17.3A2 2 0 004.3 20h15.4a2 2 0 001.7-2.7L13.7 3.9a2 2 0 00-3.4 0z" />
    </svg>
  );
}

const SAFETY = [
  {
    Icon: KeyIcon,
    title: "Your own Phoenix account",
    body: "Your SOL sits in a Phoenix account that belongs to your wallet. Latch never holds your keys, and only your wallet can withdraw.",
  },
  {
    Icon: ScaleIcon,
    title: "A price guard before every signature",
    body: "Right before you sign, Latch rebuilds the quote. If it would lock less than you were shown, it stops and shows you the new number first.",
  },
  {
    Icon: ShieldIcon,
    title: "Every transaction checked",
    body: "Latch builds each latch and unlatch itself, with a price limit it will not go past. Anything Phoenix builds for you is checked before your wallet sees it, and refused if it would do something you did not ask for.",
  },
  {
    Icon: DoorIcon,
    title: "Unlatch any time",
    body: "No lockup and no waiting period. One approval closes your latch and sends most of the SOL back to your wallet. A small reserve waits until settlement clears, then one more approval brings it back.",
  },
];

export function WhySafe() {
  return (
    <section id="safe" aria-labelledby="safe-title" className="scroll-mt-8 bg-card">
      <div className={`${container} grid gap-12 py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-28`}>
        <div className="lg:sticky lg:top-12 lg:self-start">
          <h2 id="safe-title" className={sectionTitle}>
            Built so you can check every step.
          </h2>
          <p className="mt-5 max-w-[440px] text-[17px] leading-relaxed text-ink-2">
            Latch is a thin layer over Phoenix, a fully on-chain exchange on Solana. Your SOL never passes through us.
          </p>
        </div>
        <ul className="flex flex-col">
          {SAFETY.map(({ Icon, title, body }) => (
            <li key={title} className="flex gap-4 border-t border-line py-7 first:border-t-0 first:pt-0 lg:gap-5">
              <span className="flex size-10 flex-none items-center justify-center rounded-full bg-mint text-mint-ink">
                <Icon className="size-5" />
              </span>
              <div>
                <h3 className="font-display text-[21px] leading-tight font-medium tracking-[-0.02em]">{title}</h3>
                <p className="mt-2 max-w-[560px] text-[16px] leading-relaxed text-ink-2">{body}</p>
              </div>
            </li>
          ))}
          <li className="mt-2 flex gap-4 rounded-[20px] bg-amber p-5 text-amber-ink lg:gap-5 lg:p-6">
            <span className="flex size-10 flex-none items-center justify-center rounded-full bg-paper/70">
              <NoteIcon className="size-5" />
            </span>
            <div>
              <h3 className="font-display text-[21px] leading-tight font-medium tracking-[-0.02em]">Not audited yet</h3>
              <p className="mt-2 max-w-[560px] text-[16px] leading-relaxed">
                Latch is new, and its code has not had an independent security audit. Start with an amount you are
                comfortable with.
              </p>
            </div>
          </li>
        </ul>
      </div>
    </section>
  );
}
