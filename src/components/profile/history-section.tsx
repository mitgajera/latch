"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { abs, sol, usd } from "@/lib/client/format";
import { hasCounts, summarizeHistory } from "./history-summary";
import { Section, Shimmer } from "./ui";
import { type Account, type History, type Loadable } from "./use-profile-data";

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="px-4 py-4 sm:px-5 sm:py-5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="tabular mt-1 font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">{value}</dd>
      {note && <dd className="mt-0.5 text-[13px] text-muted">{note}</dd>}
    </div>
  );
}

function dateLabel(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const grid = "grid grid-cols-2 rounded-[20px] border border-line [&>*]:border-line [&>*:nth-child(odd)]:border-r [&>*:nth-child(n+3)]:border-t";

function Earning({ account }: { account: Loadable<Account> }) {
  if (account.status !== "ready" || account.value.status !== "latched") return null;
  const perDay = account.value.fundingPerDayMicroUsd;
  const costing = BigInt(perDay) < 0n;
  return (
    <div className={`mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-[20px] px-4 py-4 sm:px-5 ${costing ? "bg-amber text-amber-ink" : "bg-mint text-mint-ink"}`}>
      <p className="text-[15px] font-medium">{costing ? "Costing now" : "Earning now"}</p>
      <p className="tabular text-[15px]">
        about <span className="font-display text-[22px] font-medium tracking-[-0.02em]">{usd(abs(perDay))}</span> a day
      </p>
      <p className="basis-full text-[13px] opacity-80">
        {usd(account.value.unsettledFundingMicroUsd, { sign: true })} so far on this latch. The rate changes every hour.
      </p>
    </div>
  );
}

export function HistorySection({
  history,
  account,
  onRetry,
}: {
  history: Loadable<History>;
  account: Loadable<Account>;
  onRetry: () => void;
}) {
  const action = (
    <Link href="/app/activity" className="text-sm font-medium text-forest underline-offset-4 hover:underline">
      All activity
    </Link>
  );

  let body: ReactNode;
  if (history.status === "loading") {
    body = (
      <div role="status" aria-label="Loading your history" className={grid}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="px-4 py-4 sm:px-5 sm:py-5">
            <Shimmer className="h-3.5 w-20" />
            <Shimmer className="mt-2.5 h-6 w-28" />
          </div>
        ))}
      </div>
    );
  } else if (history.status === "error") {
    body = (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-line px-4 py-4 sm:px-5">
        <p role="alert" className="text-[15px] text-muted">
          We could not load your history. {history.message}
        </p>
        <button type="button" onClick={onRetry} className="h-9 rounded-full bg-card px-3.5 text-sm font-medium hover:bg-line">
          Try again
        </button>
      </div>
    );
  } else {
    const { entries, partial } = history.value;
    const summary = summarizeHistory(entries);
    const counted = `your latest ${entries.length} transactions`;
    body =
      !hasCounts(summary) ? (
        <div className="rounded-[20px] border border-line px-4 py-8 text-center sm:px-5">
          <p className="text-[15px] font-medium">{partial ? `No latches in ${counted}` : "No latches yet"}</p>
          <p className="mt-1 text-[13px] text-muted">
            {partial ? "Older ones are in your full activity." : "Your totals show here after your first latch."}
          </p>
        </div>
      ) : (
        <>
          <dl className={grid}>
            <Stat label="SOL latched over time" value={`${sol(summary.latchedLamports, 4)} SOL`} />
            <Stat
              label={partial ? "Earliest latch counted" : "First latch"}
              value={
                summary.latches === 0
                  ? "None counted"
                  : summary.firstLatchAt === null
                    ? "Date unknown"
                    : dateLabel(summary.firstLatchAt)
              }
            />
            <Stat label="Latches" value={summary.latches} />
            <Stat label="Unlatches" value={summary.unlatches} />
          </dl>
          {partial && <p className="mt-2 text-[13px] text-muted">Counted from {counted}.</p>}
        </>
      );
  }

  return (
    <Section title="Your Latch history" action={action}>
      {body}
      <Earning account={account} />
    </Section>
  );
}
