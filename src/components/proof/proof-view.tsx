"use client";

import { btnInkSmall } from "../kit";
import type { ReactNode } from "react";
import { shortAddress } from "@/components/wallet";
import { usd } from "@/lib/client/format";
import { DEMO_WALLET, countLabel, proofLabel, solAmount, type ProofEntryJson, type ProofJson, type ProofKind } from "@/lib/client/proof";
import { useProof } from "./use-proof";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

function Glyph({ children, className = "size-[18px]" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`flex-none ${className}`}
    >
      {children}
    </svg>
  );
}

const KIND_ICON: Record<ProofKind, ReactNode> = {
  latch: (
    <Glyph>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Glyph>
  ),
  unlatch: (
    <Glyph>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 7.6-1.7" />
    </Glyph>
  ),
  settle: (
    <Glyph>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Glyph>
  ),
  returned: (
    <Glyph>
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </Glyph>
  ),
  setup: (
    <Glyph>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c1-3.5 3.7-5.5 7-5.5s6 2 7 5.5" />
    </Glyph>
  ),
};

const KIND_TONE: Record<ProofKind, string> = {
  latch: "bg-mint text-mint-ink",
  unlatch: "bg-sky text-sky-ink",
  settle: "bg-sky text-sky-ink",
  returned: "bg-sky text-sky-ink",
  setup: "bg-card text-ink-2",
};

const OUT_ICON = (
  <Glyph className="size-4">
    <path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />
  </Glyph>
);

function when(time: number | null): string {
  if (time === null) return "Just now";
  const date = new Date(time * 1000);
  return `${dateFormat.format(date)}, ${timeFormat.format(date)}`;
}

function Row({ entry, showWallet }: { entry: ProofEntryJson; showWallet: boolean }) {
  const label = proofLabel(entry);
  return (
    <li>
      <a
        href={`https://solscan.io/tx/${entry.signature}`}
        target="_blank"
        rel="noreferrer"
        aria-label={`${label}, ${when(entry.time)}: view on Solscan`}
        className="group -mx-3 flex items-center gap-3 rounded-2xl px-3 py-3.5 hover:bg-card focus-visible:bg-card sm:gap-4"
      >
        <span className={`flex size-10 flex-none items-center justify-center rounded-full ${KIND_TONE[entry.kind]}`}>
          {KIND_ICON[entry.kind]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{label}</span>
          <span className="tabular block truncate text-[13px] text-muted">
            {when(entry.time)}
            {showWallet && <> · {shortAddress(entry.wallet)}</>}
          </span>
        </span>
        <span className="tabular hidden flex-none font-mono text-[12px] text-muted sm:block">{entry.signature.slice(0, 8)}…</span>
        <span className="flex size-9 flex-none items-center justify-center rounded-full text-muted group-hover:text-ink">{OUT_ICON}</span>
      </a>
    </li>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-line pt-4">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="tabular font-display text-[28px] leading-none font-medium tracking-[-0.03em] sm:text-[32px]">{value}</dd>
      {note && <dd className="text-[13px] leading-snug text-muted">{note}</dd>}
    </div>
  );
}

// With nothing latched, what happened to the most recent latch, so an empty moment still says something.
function lastClosedLatch(recent: readonly ProofEntryJson[]): string | null {
  const latch = recent.find((entry) => entry.kind === "latch");
  if (!latch || latch.time === null) return null;
  const after = recent.filter((entry) => entry.time === null || entry.time > (latch.time ?? 0));
  const settled = after.some((entry) => entry.kind === "settle");
  const unlatched = settled || after.some((entry) => entry.kind === "unlatch");
  if (!unlatched) return null;
  return `The last one, ${solAmount(latch.lamports)} SOL on ${dateFormat.format(new Date(latch.time * 1000))}, was unlatched${settled ? " and settled" : ""}, with the SOL back in its wallet.`;
}

function RightNow({ proof }: { proof: ProofJson }) {
  const latched = BigInt(proof.latchedLamports) > 0n;
  if (!latched) {
    const last = lastClosedLatch(proof.recent);
    return (
      <>
        <p className="max-w-[18ch] font-display text-[34px] leading-[1.08] font-medium tracking-[-0.03em] text-balance sm:text-[44px]">
          Nothing is latched right now.
        </p>
        {last && <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-ink-2">{last}</p>}
      </>
    );
  }
  return (
    <p className="max-w-[22ch] font-display text-[34px] leading-[1.08] font-medium tracking-[-0.03em] text-balance sm:text-[44px]">
      <span className="tabular rounded-lg bg-mint px-1.5 text-mint-ink [box-decoration-break:clone]">{solAmount(proof.latchedLamports)} SOL</span>{" "}
      is latched right now, holding <span className="tabular">{usd(proof.lockedValueMicroUsd)}</span> still.
    </p>
  );
}

function Summary({ proof, stale }: { proof: ProofJson; stale: boolean }) {
  const complete = proof.totalsComplete;
  const earned = BigInt(proof.earnedMicroUsd);
  const onlyDemo = proof.wallets.length === 1 && proof.wallets[0] === DEMO_WALLET;
  const updated = timeFormat.format(new Date(proof.updatedAt * 1000));

  return (
    <>
      <section aria-labelledby="right-now" className="mt-10 lg:mt-14">
        <h2 id="right-now" className="sr-only">
          Right now
        </h2>
        <RightNow proof={proof} />
        <p className="tabular mt-5 flex items-center gap-2 text-[13px] text-muted">
          <span
            aria-hidden="true"
            className={`size-2 flex-none rounded-full ${stale ? "bg-decor" : "bg-live motion-safe:animate-live"}`}
          />
          {stale ? `Could not refresh. Last read from chain at ${updated}.` : `Read from Solana mainnet at ${updated}. Refreshes every minute.`}
        </p>

        <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4">
          <Fact label={proof.wallets.length === 1 ? "Wallet followed" : "Wallets followed"} value={`${proof.wallets.length}`} />
          <Fact label="Latches" value={`${complete ? "" : "≥ "}${proof.latches}`} />
          <Fact label="Unlatches" value={`${complete ? "" : "≥ "}${proof.unlatches}`} />
          <Fact label="Settled" value={`${complete ? "" : "≥ "}${proof.settlements}`} />
        </dl>
        {(earned !== 0n || BigInt(proof.latchedLamports) > 0n) && (
          <p className="mt-6 text-[15px] text-ink-2">
            Earned so far on what is latched now:{" "}
            <span className="tabular font-medium text-forest">{usd(earned, { sign: true })}</span>, paid hourly and not yet collected.
          </p>
        )}
      </section>

      <section aria-labelledby="recent" className="mt-14">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <h2 id="recent" className="font-display text-[22px] font-medium tracking-[-0.02em]">
            Recent on chain
          </h2>
          <p className="text-[13px] text-muted">Each line opens its transaction on Solscan</p>
        </div>
        {proof.recent.length === 0 ? (
          <p className="mt-6 rounded-[20px] bg-paper px-6 py-10 shadow-panel text-center text-[15px] text-muted">
            No latches on chain yet for the wallets below.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {proof.recent.map((entry) => (
              <Row key={entry.signature} entry={entry} showWallet={proof.wallets.length > 1} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="check" className="mt-14 rounded-[20px] bg-paper p-[18px] shadow-panel sm:p-7">
        <h2 id="check" className="font-display text-[22px] font-medium tracking-[-0.02em]">
          Check it yourself
        </h2>
        <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-ink-2">
          Latch adds no tag of its own to the transactions it builds, so this page does not find Latch users on its own. It
          follows a published list of Latch wallets and reads each one&apos;s Phoenix account and history straight from the
          chain.{" "}
          {onlyDemo
            ? "Today that list is our demo wallet, which ran the full latch, unlatch and settle cycle with real SOL."
            : `Today that list has ${countLabel(proof.wallets.length, "wallet", "wallets", true)}.`}
        </p>
        <ul className="mt-5 flex flex-col gap-2">
          {proof.wallets.map((wallet) => (
            <li key={wallet}>
              <a
                href={`https://solscan.io/account/${wallet}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-full items-center gap-2 rounded-full bg-paper px-4 py-2 text-[14px] shadow-hairline hover:text-forest"
              >
                <span className="tabular truncate font-mono text-[13px]">{wallet}</span>
                {OUT_ICON}
              </a>
            </li>
          ))}
        </ul>
        {!complete && (
          <p className="mt-4 text-[13px] text-muted">
            Counts marked ≥ cover each wallet&apos;s most recent transactions only, so the real totals are at least this.
          </p>
        )}
      </section>
    </>
  );
}

function Skeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Reading from Solana" className="mt-10 lg:mt-14">
      <div className="h-10 w-[min(420px,80%)] animate-pulse rounded-xl bg-card" />
      <div className="mt-3 h-10 w-[min(280px,60%)] animate-pulse rounded-xl bg-card" />
      <div className="mt-10 grid grid-cols-2 gap-6 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="border-t border-line pt-4">
            <div className="h-3 w-16 animate-pulse rounded bg-card" />
            <div className="mt-2 h-7 w-10 animate-pulse rounded bg-card" />
          </div>
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="mt-4 flex items-center gap-4 py-3.5">
          <div className="size-10 animate-pulse rounded-full bg-card" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 animate-pulse rounded bg-card" />
            <div className="h-3 w-20 animate-pulse rounded bg-card" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ProofView() {
  const state = useProof();
  return (
    <main className="mx-auto w-full max-w-[760px] flex-1 px-5 pt-8 pb-14 lg:pt-[52px]">
      <h1 className="font-display text-[40px] leading-none font-medium tracking-[-0.04em] lg:text-[56px]">Live proof</h1>
      <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-ink-2">
        Latch runs on Solana mainnet with real SOL. Everything on this page is read from the chain when you open it, and every line links to the transaction itself.
      </p>
      {state.status === "loading" && <Skeleton />}
      {state.status === "error" && (
        <div className="mt-10 flex flex-col items-center gap-4 rounded-[20px] bg-paper px-6 py-12 shadow-panel text-center text-[15px] text-muted">
          <p role="alert">We could not read from Solana just now. {state.message}</p>
          <button
            type="button"
            onClick={state.retry}
            className={btnInkSmall}
          >
            Try again
          </button>
        </div>
      )}
      {state.status === "ready" && <Summary proof={state.proof} stale={state.stale} />}
    </main>
  );
}
