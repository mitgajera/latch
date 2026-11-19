"use client";

import { FlatlineChart } from "./flatline-chart";
import { useWallet } from "./wallet";
import type { AccountSummary } from "@/lib/client/api";
import { abs, hasPrice, multiple, sol, usd } from "@/lib/client/format";

type Latched = Extract<AccountSummary, { status: "latched" }>;

const SAFETY = {
  safe: { label: "Very safe", marker: "22%" },
  watch: { label: "Watch", marker: "80%" },
  danger: { label: "At risk", marker: "95%" },
} as const;

export function LatchedView({
  summary,
  pricesUsd,
  priceMicroUsd,
}: {
  summary: Latched;
  pricesUsd: number[];
  priceMicroUsd: string;
}) {
  const wallet = useWallet();
  const shortSol = Number(summary.shortLamports) / 1e9;
  const held = Number(summary.heldValueMicroUsd) / 1e6;
  const market = pricesUsd.map((p) => p * shortSol);
  const marketNow = BigInt(summary.shortLamports) * BigInt(priceMicroUsd) / 1_000_000_000n;
  const diff = marketNow - BigInt(summary.heldValueMicroUsd);
  const plan = summary.unlatch.plan;
  const safety = SAFETY[summary.safety];
  const pending = BigInt(summary.unsettledFundingMicroUsd);
  const costing = BigInt(summary.fundingPerDayMicroUsd) < 0n;

  return (
    <div className="grid flex-1 grid-cols-[1fr_400px] gap-10 px-14 pt-11 pb-10">
      <div>
        <h1 className="font-display text-[64px] leading-none font-medium tracking-[-0.04em]">
          Your {sol(summary.shortLamports)} SOL is holding <span className="tabular text-forest">{usd(summary.heldValueMicroUsd)}</span>.
        </h1>
        <p className="tabular mt-3.5 text-[17px] text-muted">
          {diff === 0n
            ? "SOL is exactly where you latched it."
            : `Unlatched, it would be worth ${usd(marketNow)} right now, ${usd(diff < 0n ? -diff : diff)} ${diff < 0n ? "less" : "more"}. Your value has not moved.`}
        </p>
        {market.length > 1 && (
          <div className="mt-7 h-[500px]">
            <FlatlineChart
              market={market}
              heldValue={held}
              latchIndex={0}
              heldLabel={`Your latched value ${usd(summary.heldValueMicroUsd)}`}
              marketLabel={`If not latched ${usd(marketNow)}`}
              height={500}
            />
          </div>
        )}
      </div>

      <aside className="self-start overflow-hidden rounded-[24px] shadow-[0_0_0_1px_var(--color-line)]">
        <section className="px-6 py-[22px]">
          <h3 className="text-[15px] font-medium text-muted">{costing ? "Costing" : "Earning"}</h3>
          <div
            className={`tabular mt-1 font-display text-4xl font-medium tracking-[-0.04em] ${costing ? "text-amber-ink" : "text-sky-ink"}`}
          >
            about {usd(abs(summary.fundingPerDayMicroUsd))}
            <span className="text-xl"> a day</span>
          </div>
          <p className="tabular mt-1 text-sm text-muted">
            {usd(pending) === "$0.00"
              ? costing
                ? "Right now holding the price costs a little each hour."
                : "Paid hourly while you stay latched."
              : pending < 0n
                ? `${usd(-pending)} owed so far, taken from your account when it settles.`
                : `${usd(pending)} waiting to settle into your account.`}
          </p>
        </section>
        <section className="border-t border-line px-6 py-[22px]">
          <h3 className="text-[15px] font-medium text-muted">Safety</h3>
          <div className="mt-1 font-display text-4xl font-medium tracking-[-0.04em]">{safety.label}</div>
          {hasPrice(summary.liquidationPriceMicroUsd) && (
            <p className="tabular mt-1 text-sm text-muted">
              Only at risk if SOL passes {usd(summary.liquidationPriceMicroUsd, { cents: false })}, {multiple(summary.liquidationPriceMicroUsd, priceMicroUsd)} today.
            </p>
          )}
          <div className="relative mt-4 h-2.5 rounded-full bg-[linear-gradient(90deg,var(--color-mint)_0_74%,var(--color-amber)_74%_90%,#f6c7c0_90%)]">
            <i className="absolute -top-[5px] h-5 w-1 rounded bg-forest" style={{ left: safety.marker }} />
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted">
            <span>Safe</span>
            <span>Watch</span>
            <span>Risk</span>
          </div>
        </section>
        <section className="border-t border-line px-6 py-[22px]">
          <h3 className="text-[15px] font-medium text-muted">Unlatch</h3>
          <p className="tabular mt-1 text-sm leading-relaxed text-muted">
            {sol(plan.withdrawNowLamports)} SOL back now
            {BigInt(plan.reserveLamports) > 0n ? ` and about ${sol(plan.reserveLamports, 3)} SOL shortly after, once the last fee settles` : ""}. Same dollar
            value, minus fees.
          </p>
          <button
            type="button"
            disabled={!wallet.canSign}
            className="mt-3.5 h-12 w-full rounded-full bg-ink text-[15px] font-medium text-paper disabled:cursor-not-allowed disabled:bg-[#d5d4cc] disabled:text-muted"
          >
            {wallet.canSign ? "Unlatch all" : "Signing comes with wallet sign-in"}
          </button>
        </section>
      </aside>
    </div>
  );
}
