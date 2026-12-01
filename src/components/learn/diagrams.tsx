import type { ReactNode } from "react";

function Arrow({ direction }: { direction: "right" | "left" | "down" | "up" }) {
  const vertical = direction === "down" || direction === "up";
  const flip = direction === "left" || direction === "up" ? "rotate-180" : "";
  return vertical ? (
    <svg viewBox="0 0 12 28" fill="none" aria-hidden="true" className={`h-7 w-3 flex-none text-ink-2 ${flip}`}>
      <path d="M6 1v25M1.5 21.5 6 26l4.5-4.5" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 40 12" fill="none" aria-hidden="true" className={`h-3 w-10 flex-none text-ink-2 ${flip}`}>
      <path d="M1 6h36M32 1.5 37.5 6 32 10.5" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Node({ title, children, tone = "plain" }: { title: string; children?: ReactNode; tone?: "plain" | "account" }) {
  return (
    <div
      className={`flex flex-col gap-2 rounded-2xl px-4 py-3.5 ${
        tone === "account" ? "bg-paper shadow-[0_0_0_1px_var(--color-line),0_12px_28px_-18px_rgba(11,11,10,.25)]" : "bg-paper/70"
      }`}
    >
      <p className="font-display text-[15px] font-medium tracking-[-0.01em]">{title}</p>
      {children}
    </div>
  );
}

function Connector({ top, bottom, vertical }: { top: string; bottom?: string; vertical?: boolean }) {
  return (
    <div
      className={`flex items-center justify-center gap-1 text-center text-[12px] leading-tight text-ink-2 ${
        vertical ? "flex-row gap-3 py-1" : "flex-col px-1"
      }`}
    >
      <div className={`flex items-center gap-1.5 ${vertical ? "flex-row-reverse" : "flex-col"}`}>
        <span>{top}</span>
        <Arrow direction={vertical ? "down" : "right"} />
      </div>
      {bottom && (
        <div className={`flex items-center gap-1.5 ${vertical ? "flex-row" : "flex-col"}`}>
          <Arrow direction={vertical ? "up" : "left"} />
          <span>{bottom}</span>
        </div>
      )}
    </div>
  );
}

// Wallet, the user's own Phoenix account, and Phoenix's market, with what moves between them.
export function FlowDiagram() {
  return (
    <figure className="my-10 rounded-[24px] bg-card p-4 sm:p-6">
      <div className="hidden grid-cols-[1fr_auto_1.35fr_auto_1fr] items-center gap-2 sm:grid">
        <Node title="Your wallet">
          <p className="text-[13px] leading-snug text-muted">Holds your SOL before and after.</p>
        </Node>
        <Connector top="Latch" bottom="Unlatch" />
        <Account />
        <Connector top="Holds the price" bottom="Earning, hourly" />
        <Node title="Phoenix market">
          <p className="text-[13px] leading-snug text-muted">Where the steady-price position lives.</p>
        </Node>
      </div>
      <div className="flex flex-col gap-1 sm:hidden">
        <Node title="Your wallet">
          <p className="text-[13px] leading-snug text-muted">Holds your SOL before and after.</p>
        </Node>
        <Connector top="Latch" bottom="Unlatch" vertical />
        <Account />
        <Connector top="Holds the price" bottom="Earning, hourly" vertical />
        <Node title="Phoenix market">
          <p className="text-[13px] leading-snug text-muted">Where the steady-price position lives.</p>
        </Node>
      </div>
      <figcaption className="mt-4 text-[13px] leading-relaxed text-muted">
        Your SOL moves only between your wallet and your own Phoenix account. Earning can go either way: it is paid to
        you or by you each hour.
      </figcaption>
    </figure>
  );
}

function Account() {
  return (
    <Node title="Your Phoenix account" tone="account">
      <span className="rounded-lg bg-mint px-2.5 py-1.5 text-[13px] leading-snug text-mint-ink">Your SOL, as backing</span>
      <span className="rounded-lg bg-sky px-2.5 py-1.5 text-[13px] leading-snug text-sky-ink">
        A position of the same size that moves the other way
      </span>
    </Node>
  );
}

const EXAMPLE = [
  { label: "SOL falls to $80", sol: "$800", position: "+$200", total: "$1,000", solLeft: "10 SOL, plus $200 as dollars" },
  { label: "SOL stays at $100", sol: "$1,000", position: "$0", total: "$1,000", solLeft: "10 SOL" },
  { label: "SOL rises to $130", sol: "$1,300", position: "-$300", total: "$1,000", solLeft: "about 7.7 SOL" },
];

// A worked example with round numbers, before fees and earnings.
export function MoveExample() {
  return (
    <figure className="my-10">
      {/* Phones: one block per scenario instead of a table that would scroll sideways. */}
      <div className="rounded-[20px] border border-line sm:hidden">
        <p className="rounded-t-[20px] bg-card px-4 py-3 text-[13px] font-medium text-muted">10 SOL latched at $100</p>
        <ul className="divide-y divide-line">
          {EXAMPLE.map((row) => (
            <li key={row.label} className="px-4 py-3.5">
              <p className="text-[15px] font-medium">{row.label}</p>
              <dl className="tabular mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[14px]">
                <dt className="text-muted">Your SOL</dt>
                <dd className="text-right text-ink-2">{row.sol}</dd>
                <dt className="text-muted">Position</dt>
                <dd className="text-right text-ink-2">{row.position}</dd>
                <dt className="text-muted">Together</dt>
                <dd className="text-right font-medium text-forest">{row.total}</dd>
                <dt className="text-muted">Back on unlatch</dt>
                <dd className="text-right text-ink-2">{row.solLeft}</dd>
              </dl>
            </li>
          ))}
        </ul>
      </div>
      <div className="hidden overflow-hidden rounded-[20px] border border-line sm:block">
        <table className="tabular w-full text-left text-[14px]">
          <caption className="bg-card px-4 pt-3 text-left text-[13px] font-medium text-ink-2">10 SOL latched at $100</caption>
          <thead className="bg-card text-[13px] text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                Price move
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium">
                Your SOL
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium">
                Position
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium">
                Together
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Back on unlatch
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {EXAMPLE.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="px-4 py-3 font-medium">
                  {row.label}
                </th>
                <td className="px-3 py-3 text-right text-ink-2">{row.sol}</td>
                <td className="px-3 py-3 text-right text-ink-2">{row.position}</td>
                <td className="px-3 py-3 text-right font-medium text-forest">{row.total}</td>
                <td className="px-4 py-3 text-right text-ink-2">{row.solLeft}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className="mt-3 text-[13px] leading-relaxed text-muted">
        Round numbers for illustration, before fees and earnings. The dollars stay put; after a rise, those dollars are
        fewer SOL. After a fall, the SOL comes back to your wallet and the $200 gained stays in your Phoenix account as
        dollars.
      </figcaption>
    </figure>
  );
}

// Where the safety levels fall for a typical latch, as multiples of the price you latched at.
// From lib/latch/risk.ts: the at-risk price sits near 4.55x entry, "Watch" starts when it is under 2.5x
// today's price (SOL near 1.8x entry) and "At risk" under 1.5x (SOL near 3x entry).
const AT = (multiple: number) => `${((multiple - 1) / 4) * 100}%`;

export function SafetyScale() {
  return (
    <figure className="mt-5 rounded-[20px] bg-card px-4 pt-5 pb-4 sm:px-6">
      <div className="relative" aria-hidden="true">
        <div className="flex h-3 overflow-hidden rounded-full">
          <span className="bg-mint" style={{ width: AT(1.8) }} />
          <span className="bg-amber" style={{ width: `calc(${AT(3)} - ${AT(1.8)})` }} />
          <span className="bg-[#f6c7c0]" style={{ width: `calc(${AT(4.55)} - ${AT(3)})` }} />
          <span className="flex-1 bg-line" />
        </div>
        <span className="absolute -top-1.5 h-6 w-[2px] rounded-full bg-amber-ink" style={{ left: AT(4.55) }} />
        <div className="relative mt-2 h-4 text-[12px] text-muted">
          {[1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              className={`tabular absolute ${n === 1 ? "" : n === 5 ? "-translate-x-full" : "-translate-x-1/2"}`}
              style={{ left: AT(n) }}
            >
              {n}×
            </span>
          ))}
        </div>
      </div>
      <ul className="mt-4 grid gap-x-5 gap-y-1.5 text-[13px] text-ink-2 sm:grid-cols-2">
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-mint" aria-hidden="true" />
          Very safe: up to about 1.8×
        </li>
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-amber" aria-hidden="true" />
          Watch: from about 1.8×
        </li>
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-[#f6c7c0]" aria-hidden="true" />
          At risk: from about 3×
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-[2px] rounded-full bg-amber-ink" aria-hidden="true" />
          At-risk price: about 4.5×
        </li>
      </ul>
      <figcaption className="mt-3 text-[13px] leading-relaxed text-muted">
        SOL&apos;s price as a multiple of the price you latched at, for a typical latch and approximately. Your own at-risk
        price and safety level are on the latched screen.
      </figcaption>
    </figure>
  );
}
