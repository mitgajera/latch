import Link from "next/link";
import { ArrowIcon, KeyIcon, ShieldIcon } from "@/components/icons";
import { container, sectionTitle } from "./styles";

const STEPS = [
  {
    title: "Latch",
    body: "Pick how much SOL to lock, in SOL or in dollars. You see the dollar value you lock, worst case first, before you sign anything.",
    tag: "One approval",
    tone: "bg-mint text-mint-ink",
  },
  {
    title: "It holds",
    body: "SOL moves. Your dollar value stays put. Each hour you earn a little, or pay a little when the rate turns negative.",
    tag: "Every hour",
    tone: "bg-sky text-sky-ink",
  },
  {
    title: "Unlatch",
    body: "Unlatch whenever you like, with one approval. Most of your SOL comes back right away and a small reserve follows once settlement clears. Same dollars, so fewer SOL if the price went up.",
    tag: "Any time",
    tone: "bg-amber text-amber-ink",
  },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className={`${container} scroll-mt-8 py-20 lg:py-28`}>
      <h2 id="how-title" className={`${sectionTitle} max-w-[720px]`}>
        One step in, one step out.
      </h2>
      <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8 lg:mt-16 lg:gap-12">
        {STEPS.map((step, index) => (
          <li key={step.title} className="flex flex-col gap-4 border-t border-line pt-6">
            <div className="flex items-center justify-between gap-3">
              <span className="tabular font-display text-[15px] font-medium text-muted">Step {index + 1}</span>
              <span className={`rounded-full px-3 py-1 text-[13px] font-medium ${step.tone}`}>{step.tag}</span>
            </div>
            <h3 className="font-display text-[28px] leading-none font-medium tracking-[-0.03em] lg:text-[32px]">{step.title}</h3>
            <p className="max-w-[380px] text-[16px] leading-relaxed text-ink-2">{step.body}</p>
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
    body: "Latch builds every latch and unlatch itself from Phoenix's own instructions, with a price limit set. The settlement swap Phoenix builds is decoded and simulated first, and refused if it would touch your funds in a way you did not ask for.",
  },
  {
    Icon: DoorIcon,
    title: "Unlatch any time",
    body: "No lockup and no waiting period. One approval closes your latch and sends most of the SOL back to your wallet. A small reserve follows once settlement clears.",
  },
];

export function WhySafe() {
  return (
    <section aria-labelledby="safe-title" className="bg-card">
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

export function ShieldTeaser() {
  return (
    <section aria-labelledby="shield-title" className={`${container} py-20 lg:py-28`}>
      <div className="flex flex-col gap-6 rounded-[28px] bg-sky p-7 text-sky-ink sm:p-10 lg:flex-row lg:items-center lg:justify-between lg:gap-12 lg:p-12">
        <div className="flex gap-4">
          <ShieldIcon className="mt-1 size-7" />
          <div>
            <h2 id="shield-title" className="font-display text-[26px] leading-tight font-medium tracking-[-0.03em] sm:text-[30px]">
              Event shield
            </h2>
            <p className="mt-2 max-w-[600px] text-[17px] leading-relaxed">
              Big US announcements can swing SOL within minutes. Latch shows when the next ones land, so you can latch
              before and unlatch after.
            </p>
          </div>
        </div>
        <Link
          href="/app"
          className="inline-flex h-12 flex-none items-center gap-2 self-start rounded-full bg-sky-ink px-5 text-[15px] font-medium text-paper transition-colors hover:bg-[#0f2457] lg:self-center"
        >
          See what is ahead
          <ArrowIcon className="size-4" />
        </Link>
      </div>
    </section>
  );
}
