"use client";

import { useEffect, useState } from "react";
import { useAppData } from "@/components/app-data";
import { AppMain } from "@/components/app-shell";
import { Figure } from "@/components/figure";
import { PanelHead, Tag, TokenLogo, panel } from "@/components/kit";
import { StakeCard } from "@/components/stake-card";
import { EarnAutopilot } from "@/components/trigger-auto";
import { VenueRates } from "@/components/venue-rates";
import { annualizedPercent } from "@/lib/latch/rate";

const DAYS_PER_YEAR = 365;
const earnedText = (dollars: number) => `${dollars < 0 ? "-" : ""}$${Math.abs(dollars).toFixed(6)}`;
const DAY_MS = 86_400_000;

// The live yearly rate as a big figure: the number large, "% a year" small beside it.
function RateHero({ rate }: { rate: number | null }) {
  const costing = rate !== null && rate < 0;
  return (
    <div>
      <h1 className="sr-only">Earn</h1>
      <p className="mt-1.5 text-[13px] text-muted">{costing ? "Costing right now, while latched" : "Earning right now, while latched"}</p>
      <p className={`font-display text-[56px] leading-none font-medium tracking-[-0.04em] lg:text-[72px] ${costing ? "text-amber-ink" : ""}`}>
        {rate === null ? (
          <span className="inline-block h-[0.9em] w-[3ch] animate-pulse rounded-xl bg-line align-middle motion-reduce:animate-none" />
        ) : (
          <Figure value={Math.round(Math.abs(rate) * 10)} format={(tenths) => (tenths / 10).toFixed(1)} animate="enter" />
        )}
        <small className="ml-1 text-[0.42em] tracking-[-0.01em] text-muted">% a year</small>
      </p>
    </div>
  );
}

// What the latch has earned and not yet settled, moving each second at the current pace until the
// next refresh brings the real figure.
function EarnedPanel({ pending, perDay }: { pending: string; perDay: string }) {
  const [tick, setTick] = useState({ key: pending, ms: 0 });
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setTick({ key: pending, ms: Date.now() - start }), 1000);
    return () => clearInterval(timer);
  }, [pending]);
  const elapsed = tick.key === pending ? tick.ms : 0;
  const daily = Number(perDay);
  const value = (Number(pending) + (daily * elapsed) / DAY_MS) / 1e6;
  return (
    <section aria-label="Earned so far" className={`${panel} lift flex flex-wrap items-baseline justify-between gap-3`}>
      <div>
        <p className="text-[13px] text-muted">Earned so far</p>
        <p className={`tabular text-[26px] leading-[1.1] font-medium tracking-[-0.02em] ${value < 0 ? "text-amber-ink" : ""}`}>
          <Figure value={value} format={earnedText} animate="roll" />
        </p>
        <p className="tabular mt-1 text-xs text-muted">
          {daily < 0 ? "Costs" : "Earns"} about ${(Math.abs(daily) / 1e6).toFixed(Math.abs(daily) < 10_000 ? 4 : 2)} a day at this pace
        </p>
      </div>
      <Tag on={daily >= 0}>
        <span aria-hidden="true" className="flex h-[11px] items-end gap-0.5">
          {[0, 1, 2].map((i) => (
            <i key={i} style={{ animationDelay: `${-i * 0.35}s` }} className="h-full w-[2.5px] origin-bottom rounded-full bg-live motion-safe:animate-eq" />
          ))}
        </span>
        {daily >= 0 ? "adding every second" : "costing every second"}
      </Tag>
    </section>
  );
}

// What the current rate pays on one SOL, for someone not latched yet.
function PaysPanel({ rate, priceMicroUsd }: { rate: number | null; priceMicroUsd: string | null }) {
  const price = priceMicroUsd ? Number(priceMicroUsd) / 1e6 : null;
  const perDay = rate !== null && price !== null ? (price * rate) / 100 / DAYS_PER_YEAR : null;
  return (
    <section className="min-w-0 rounded-[24px] bg-paper p-[18px] shadow-card lift">
      <PanelHead title="On 1 SOL, latched today">
        <TokenLogo name="sol" size={22} label />
      </PanelHead>
      <dl className="tabular grid grid-cols-3 text-sm">
        {[
          { label: "A day", value: perDay },
          { label: "A month", value: perDay === null ? null : perDay * 30 },
          { label: "A year", value: perDay === null ? null : perDay * DAYS_PER_YEAR },
        ].map((row, i) => (
          <div key={row.label} className={`grid gap-0.5 ${i ? "border-l border-chart-guide pl-3" : ""}`}>
            <dt className="text-xs text-muted">{row.label}</dt>
            <dd className={`font-display text-xl font-medium tracking-[-0.02em] ${row.value !== null && row.value < 0 ? "text-amber-ink" : ""}`}>
              {row.value === null ? "‒" : `${row.value < 0 ? "-" : ""}$${Math.abs(row.value).toFixed(row.label === "A day" ? 3 : 2)}`}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 border-t border-line pt-3 text-[12.5px] text-muted">If this hour&apos;s rate held. It will not stay exactly here.</p>
    </section>
  );
}

export function EarnScreen() {
  const { market, price, staking, account, refresh } = useAppData();
  const rate = market ? annualizedPercent(market.hourlyFundingRate) : null;
  const latched = account?.status === "latched" ? account : null;
  return (
    <AppMain>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-[minmax(0,1.25fr)_minmax(330px,1fr)] lg:items-start lg:gap-5">
        <div className="stagger grid grid-cols-[minmax(0,1fr)] content-start gap-3.5">
          <RateHero rate={rate} />
          {!latched && <PaysPanel rate={rate} priceMicroUsd={price} />}
          <StakeCard summary={staking.summary} unavailable={staking.failed} priceMicroUsd={price} onChanged={refresh} />
        </div>
        <div className="stagger grid grid-cols-[minmax(0,1fr)] content-start gap-3.5">
          <EarnAutopilot />
          <VenueRates />
          {latched && <EarnedPanel pending={latched.unsettledFundingMicroUsd} perDay={latched.fundingPerDayMicroUsd} />}
        </div>
      </div>
    </AppMain>
  );
}
