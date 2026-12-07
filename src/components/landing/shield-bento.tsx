"use client";

import type { ReactNode } from "react";
import { GLYPHS, Glyph, TokenLogo } from "@/components/kit";
import { usd } from "@/lib/client/format";
import { upcomingEvents } from "@/lib/events/calendar";
import { chanceText, closeDayText } from "@/lib/events/gauge";
import { annualizedPercent, formatAnnualPercent } from "@/lib/latch/rate";
import { container, sectionTitle } from "./styles";
import { useMarket } from "./use-market";
import { momentName, nextMoment, shortLeft, useDropOdds, useMinute } from "./use-live";

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

function Tile({ icon, label, dark = false, className = "", children }: { icon: ReactNode; label: string; dark?: boolean; className?: string; children: ReactNode }) {
  return (
    <article
      className={`relative grid min-h-[300px] content-start gap-4 overflow-hidden rounded-[28px] p-6 lg:p-7 ${
        dark ? "lnd-night text-mint shadow-[0_40px_80px_-40px_rgba(15,61,48,.6)]" : "bg-paper shadow-card"
      } ${className}`}
    >
      <span className={`inline-flex items-center gap-2 text-[13px] font-semibold ${dark ? "text-forest-soft" : "text-muted"}`}>
        <Glyph className={`size-4 ${dark ? "text-mint" : "text-forest"}`}>{icon}</Glyph>
        {label}
      </span>
      {children}
    </article>
  );
}

const tileTitle = "font-display text-[26px] leading-[1.08] font-medium tracking-[-0.03em] text-balance";
const huge = "tabular font-display text-[64px] leading-[0.95] font-medium tracking-[-0.05em] lg:text-[84px]";
const hugeUnit = "ml-1.5 font-display text-[.32em] font-medium tracking-[-0.01em]";
const body = "max-w-[40ch] text-[15px] leading-relaxed";

function Pending({ width = "3ch" }: { width?: string }) {
  return (
    <>
      <span aria-hidden="true" className="inline-block h-[0.7em] rounded-xl bg-current opacity-10 motion-safe:animate-pulse" style={{ width }} />
      <span className="sr-only">Loading</span>
    </>
  );
}

function EventTile() {
  const now = useMinute();
  const moment = now === null ? null : nextMoment(now);
  const events = now === null ? null : upcomingEvents(now, 3);
  return (
    <Tile icon={GLYPHS.calendar} label="Event Shield" className="lg:col-span-4">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h3 className={tileTitle}>Latched before every Fed and CPI.</h3>
          <p className={`${body} mt-2 text-ink-2`}>Half an hour before. Lets go two, six or 24 hours after, your pick.</p>
        </div>
        <div>
          <div className={huge}>{moment && now !== null ? shortLeft(moment.at, now) : <Pending width="4ch" />}</div>
          <small className="text-[13px] text-muted">until the {moment ? momentName(moment) : "next moment"}</small>
        </div>
      </div>
      <ol className="mt-1 border-b border-line" aria-busy={events === null}>
        {(events ?? []).map((event) => (
          <li key={event.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-3 border-t border-line py-3 text-[14.5px]">
            <span className="tabular font-semibold">{dayFormat.format(event.at)}</span>
            <span className="truncate">{event.title}</span>
            <span className="tabular text-[13px] text-muted">{now !== null && shortLeft(event.at, now)}</span>
          </li>
        ))}
      </ol>
    </Tile>
  );
}

function OddsTile() {
  const now = useMinute();
  const odds = useDropOdds();
  const width = odds ? Math.min(100, Math.max(2, odds.percent)) : 0;
  return (
    <Tile icon={GLYPHS.odds} label="Odds Shield" className="lg:col-span-2">
      <div className={huge}>{odds ? chanceText(odds.percent) : "--"}</div>
      <p className={`${body} text-ink-2`}>
        {odds && now !== null
          ? `Chance SOL falls below ${usd(odds.strikeMicroUsd, { cents: false })}, about 10%, by the close ${closeDayText(new Date(odds.closesAt).toISOString(), now)}.`
          : "Chance of a 10% fall, from the prediction markets."}{" "}
        Latch steps in when it passes your line.
      </p>
      <div className="h-2.5 overflow-hidden rounded-full bg-card" aria-hidden="true">
        <i className="block h-full rounded-full bg-gradient-to-r from-[#6f86c8] to-sky-ink transition-[width] duration-1000" style={{ width: `${width}%` }} />
      </div>
      <a
        href={odds?.url ?? "https://kalshi.com"}
        target="_blank"
        rel="noreferrer"
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-[12.5px] text-muted hover:text-ink"
      >
        <TokenLogo name="kalshi" size={18} />
        From Kalshi, refreshed every minute
      </a>
    </Tile>
  );
}

function PriceTile() {
  const { market } = useMarket();
  return (
    <Tile icon={GLYPHS.floor} label="Price Shield" className="lg:col-span-2">
      <h3 className={tileTitle}>A floor you pick.</h3>
      <p className={`${body} text-ink-2`}>If SOL falls to your price, Latch locks the dollar value before it falls further.</p>
      <div className="relative mt-1 h-[120px]" aria-hidden="true">
        <svg viewBox="0 0 300 120" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <defs>
            <linearGradient id="floor-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#cdeedd" stopOpacity=".9" />
              <stop offset="1" stopColor="#cdeedd" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" x2="300" y1="70" y2="70" stroke="var(--color-ink)" strokeDasharray="4 5" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          <path d="M170 70 L300 70 L300 120 L170 120 Z" fill="url(#floor-fade)" />
          <path d="M0 20 L18 16 L36 25 L54 18 L74 28 L92 24 L110 37 L128 44 L146 54 L162 64 L170 70" fill="none" stroke="var(--color-ink)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          <path d="M170 70 L186 84 L204 80 L222 94 L240 90 L258 104 L278 98 L300 110" fill="none" stroke="#8f8e86" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          <path d="M170 70 L300 70" fill="none" stroke="var(--color-forest)" strokeWidth="3.5" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
        </svg>
        <span className="absolute top-[58%] left-[56.7%] size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-forest ring-4 ring-paper" />
        <span className="absolute top-[58%] left-[56.7%] -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-full bg-forest px-2.5 py-1 text-[11.5px] font-semibold whitespace-nowrap text-mint">
          Latched at your floor
        </span>
      </div>
      <p className="tabular text-[13px] text-muted">SOL now {market ? usd(market.markPriceMicroUsd) : <Pending />}</p>
    </Tile>
  );
}

function EarnTile() {
  const { market, at, failed } = useMarket();
  const annual = market ? formatAnnualPercent(annualizedPercent(market.hourlyFundingRate)) : null;
  const costs = annual?.startsWith("-") ?? false;
  return (
    <Tile icon={GLYPHS.bolt} label="Earn while latched" dark className="lg:col-span-4">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className={`${huge} text-white`}>
            {annual ? annual.replace("%", "") : <Pending />}
            <span className={`${hugeUnit} text-forest-soft`}>% a year</span>
          </div>
          <p className={`${body} mt-3 text-forest-soft`}>
            Latched SOL earns a little each hour, paid into your own Phoenix account. The rate changes every hour and can turn negative
            {costs ? ", as it is right now." : "."}
          </p>
        </div>
        <div className="grid gap-1">
          <small className="text-[12.5px] text-forest-soft">SOL price on Phoenix</small>
          <span className="tabular font-display text-[30px] leading-none font-medium tracking-[-0.03em] text-white">
            {market ? usd(market.markPriceMicroUsd) : <Pending width="5ch" />}
          </span>
        </div>
      </div>
      <p className="tabular mt-auto flex items-center gap-2 text-[12.5px] text-forest-soft">
        <TokenLogo name="phoenix" size={20} />
        {failed ? "Phoenix is not answering right now." : at ? `Live from Phoenix, updated ${timeFormat.format(at)}` : "Loading from Phoenix"}
      </p>
    </Tile>
  );
}

function StakeTile() {
  return (
    <Tile icon={GLYPHS.stack} label="While your SOL is free" className="lg:col-span-3">
      <h3 className={tileTitle}>It still earns, staked.</h3>
      <div className="flex items-center gap-3">
        <TokenLogo name="jitosol" size={56} />
        <span className="text-[14px] text-ink-2">JitoSOL, at Jito&apos;s own staking rate</span>
      </div>
      <p className={`${body} text-ink-2`}>Stake the SOL you are not latching from the Earn tab, and unstake it whenever you want it back.</p>
    </Tile>
  );
}

function UnlatchTile() {
  return (
    <Tile icon={GLYPHS.open} label="Unlatch" className="lg:col-span-3">
      <h3 className={tileTitle}>Any time, all or part.</h3>
      <div className="mx-3 mt-2" aria-hidden="true">
        <div className="relative h-[52px]">
          <span className="absolute inset-x-0 top-[30px] h-[5px] rounded-full bg-card" />
          <span className="absolute top-[30px] left-0 h-[5px] w-1/2 rounded-full bg-forest" />
          {[25, 50, 75, 100].map((left) => (
            <span key={left} className="absolute top-[26px] -ml-px h-[13px] w-0.5 rounded-full bg-line" style={{ left: `${left}%` }} />
          ))}
          <span className="absolute top-[32.5px] left-1/2 size-[26px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_.5px_rgba(0,0,0,.08),0_3px_8px_rgba(0,0,0,.2)]" />
          <span className="absolute top-0 left-1/2 -translate-x-1/2 rounded-[9px] bg-ink px-2 py-0.5 text-[12px] font-semibold text-white">50%</span>
        </div>
        <div className="flex justify-between text-[11.5px] text-muted">
          <span>0</span>
          <span>25%</span>
          <span>50%</span>
          <span>75%</span>
          <span>All</span>
        </div>
      </div>
      <p className={`${body} text-ink-2`}>No lockup. Most of it is back in your wallet right away, the last bit once settlement clears.</p>
    </Tile>
  );
}

export function ShieldBento() {
  return (
    <section id="shields" aria-labelledby="shield-title" className="scroll-mt-8 pb-24 lg:pb-32">
      <div className={container}>
        <h2 id="shield-title" className={`${sectionTitle} mx-auto max-w-[1000px] text-center`}>
          <span className="block text-muted">Phoenix protects. Prediction markets decide.</span>
          Set your shields once.
        </h2>
        <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-6">
          <EventTile />
          <OddsTile />
          <PriceTile />
          <EarnTile />
          <StakeTile />
          <UnlatchTile />
        </div>
      </div>
    </section>
  );
}
