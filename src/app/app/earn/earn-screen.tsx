"use client";

import Link from "next/link";
import { useAppData } from "@/components/app-data";
import { AppMain } from "@/components/app-shell";
import { Figure, usdFormat } from "@/components/figure";
import { GLYPHS, Glyph, PanelHead, Tag, TokenLogo, panel } from "@/components/kit";
import { StakeCard } from "@/components/stake-card";
import { AutoTrigger } from "@/components/trigger-auto";
import { VenueRates } from "@/components/venue-rates";
import { useWallet } from "@/components/wallet";
import { sol, usd } from "@/lib/client/format";
import { annualizedPercent } from "@/lib/latch/rate";

const microUsd = usdFormat();
const DAYS_PER_YEAR = 365;

// The live yearly rate as a big figure: the number large, "% a year" small beside it.
function RateHero({ rate }: { rate: number | null }) {
  const costing = rate !== null && rate < 0;
  return (
    <div>
      <h1 className="sr-only">Earn</h1>
      <p className="text-[13px] text-muted">{costing ? "Costing right now, while latched" : "Earning right now, while latched"}</p>
      <p className={`mt-1 font-display text-[56px] leading-none font-medium tracking-[-0.04em] lg:text-[72px] ${costing ? "text-amber-ink" : ""}`}>
        {rate === null ? (
          <span className="inline-block h-[0.9em] w-[3ch] animate-pulse rounded-xl bg-line align-middle motion-reduce:animate-none" />
        ) : (
          <Figure value={Math.round(Math.abs(rate) * 10)} format={(tenths) => (tenths / 10).toFixed(1)} animate="enter" />
        )}
        <small className="ml-1 text-[0.42em] tracking-[-0.01em] text-muted">% a year</small>
      </p>
      <p className="mt-2 max-w-[460px] text-sm leading-relaxed text-muted">
        Phoenix pays a latch every hour. The rate changes hour to hour and can turn negative, so this is today&apos;s pace, not a promise.
      </p>
    </div>
  );
}

// What the current rate pays, on the user's own latch when there is one, else on one SOL.
function PaysPanel({ rate, priceMicroUsd }: { rate: number | null; priceMicroUsd: string | null }) {
  const { account } = useAppData();
  const latched = account?.status === "latched" ? account : null;
  if (latched) {
    const perDay = BigInt(latched.fundingPerDayMicroUsd);
    const pending = BigInt(latched.unsettledFundingMicroUsd);
    return (
      <section className={`${panel} lift`}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-[13px] text-muted">Earned so far</p>
            <p className="tabular font-display text-[26px] leading-tight font-medium tracking-[-0.02em] text-forest">
              <Figure value={Number(pending)} format={microUsd} animate="enter" />
            </p>
          </div>
          <Tag on={perDay >= 0n}>
            <span aria-hidden="true" className="flex h-[11px] items-end gap-0.5">
              {[0, 1, 2].map((i) => (
                <i
                  key={i}
                  style={{ animationDelay: `${-i * 0.35}s` }}
                  className="h-full w-[2.5px] origin-bottom rounded-full bg-live motion-safe:animate-eq"
                />
              ))}
            </span>
            paid every hour
          </Tag>
        </div>
        <dl className="tabular mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
          <div>
            <dt className="text-xs text-muted">{perDay < 0n ? "Costs" : "Earns"} a day</dt>
            <dd className="font-semibold">about {usd(perDay < 0n ? -perDay : perDay)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">On your latch</dt>
            <dd className="font-semibold">{sol(latched.shortLamports, 3)} SOL</dd>
          </div>
        </dl>
      </section>
    );
  }
  const price = priceMicroUsd ? Number(priceMicroUsd) / 1e6 : null;
  const perDay = rate !== null && price !== null ? (price * rate) / 100 / DAYS_PER_YEAR : null;
  return (
    <section className={`${panel} lift`}>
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

function HowItEarns() {
  return (
    <section className={`${panel} lift`}>
      <PanelHead title="How a latch earns" />
      <ol className="grid gap-3 text-[13.5px] text-ink-2">
        {[
          "Your SOL sits in your own Phoenix account, held at today's dollar value.",
          "Each hour, Phoenix pays the steady side while most people there expect SOL to rise.",
          "When it turns the other way, holding costs a little instead. Earnings guard can let go for you.",
        ].map((line, i) => (
          <li key={line} className="grid grid-cols-[24px_minmax(0,1fr)] gap-2.5">
            <span className="tabular grid size-6 place-items-center rounded-full bg-mint text-xs font-semibold text-mint-ink">{i + 1}</span>
            <span>{line}</span>
          </li>
        ))}
      </ol>
      <div className="mt-3.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[13px] font-semibold text-forest">
        <Link href="/app/protect" className="group inline-flex items-center gap-0.5">
          Earnings guard
          <Glyph className="size-[15px] transition-transform duration-250 group-hover:translate-x-0.5">{GLYPHS.chev}</Glyph>
        </Link>
        <Link href="/learn" className="group inline-flex items-center gap-0.5">
          Learn more
          <Glyph className="size-[15px] transition-transform duration-250 group-hover:translate-x-0.5">{GLYPHS.chev}</Glyph>
        </Link>
      </div>
    </section>
  );
}

export function EarnScreen() {
  const { market, price, staking, refresh } = useAppData();
  const wallet = useWallet();
  const rate = market ? annualizedPercent(market.hourlyFundingRate) : null;
  return (
    <AppMain>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-[minmax(0,1.25fr)_minmax(330px,1fr)] lg:items-start lg:gap-5">
        <div className="stagger grid grid-cols-[minmax(0,1fr)] content-start gap-3.5">
          <RateHero rate={rate} />
          <PaysPanel rate={rate} priceMicroUsd={price} />
          {wallet.address && <AutoTrigger />}
          <VenueRates />
          <HowItEarns />
        </div>
        <div className="stagger grid grid-cols-[minmax(0,1fr)] content-start gap-3.5 lg:pt-1">
          <StakeCard summary={staking.summary} unavailable={staking.failed} priceMicroUsd={price} onChanged={refresh} />
        </div>
      </div>
    </AppMain>
  );
}
