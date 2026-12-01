"use client";

import { useEffect, useState } from "react";
import { api, type MarketSummary } from "@/lib/client/api";
import { usd } from "@/lib/client/format";
import { chance, fetchOdds, type SolOddsJson } from "@/lib/client/odds";
import { annualizedPercent, formatAnnualPercent } from "@/lib/latch/rate";

const REFRESH_MS = 30_000;
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
// Kalshi markets close on UTC dates, so show the date in UTC rather than shifting it a day.
const closeFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function useMarket() {
  const [market, setMarket] = useState<MarketSummary | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .market()
        .then((m) => {
          if (!alive) return;
          setMarket(m);
          setAt(Date.now());
          setFailed(false);
        })
        .catch(() => alive && setFailed(true));
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return { market, at, failed: failed && market === null };
}

const ODDS_REFRESH_MS = 60_000;
const MAX_TIMEOUT_MS = 2_147_483_647;

// The open Kalshi SOL market, refreshed with the server's one-minute cache. An answer without an open
// market clears the line, and a market that closes while the page is open is dropped at its close.
function useSolOdds() {
  const [odds, setOdds] = useState<SolOddsJson | null>(null);
  useEffect(() => {
    let alive = true;
    let controller = new AbortController();
    const load = () => {
      controller.abort();
      controller = new AbortController();
      fetchOdds(controller.signal).then((o) => {
        if (!alive) return;
        setOdds(o.available && o.sol && Date.parse(o.sol.closesAt) > Date.now() ? o.sol : null);
      });
    };
    load();
    const timer = setInterval(load, ODDS_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      controller.abort();
    };
  }, []);
  useEffect(() => {
    if (!odds) return;
    const timer = setTimeout(() => setOdds(null), Math.min(Math.max(Date.parse(odds.closesAt) - Date.now(), 0), MAX_TIMEOUT_MS));
    return () => clearTimeout(timer);
  }, [odds]);
  return odds;
}

function Figure({ label, value, unit, children }: { label: string; value: string | null; unit?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-white/15 pt-6">
      <dt className="text-[15px] font-medium text-forest-soft">{label}</dt>
      <dd className="flex flex-col gap-3">
        <span className="tabular font-display text-[56px] leading-[0.95] font-medium tracking-[-0.04em] text-mint sm:text-[72px] lg:text-[88px]">
          {value ?? (
            <>
              <span aria-hidden="true" className="inline-block h-[0.72em] w-[4ch] rounded-xl bg-white/10 align-baseline motion-safe:animate-pulse" />
              <span className="sr-only">Loading</span>
            </>
          )}
          {value && unit && <span className="ml-3 align-baseline font-sans text-[18px] font-medium tracking-normal text-forest-soft sm:text-[20px]">{unit}</span>}
        </span>
        {children}
      </dd>
    </div>
  );
}

export function LiveNumbers() {
  const { market, at, failed } = useMarket();
  const odds = useSolOdds();
  const annual = market ? annualizedPercent(market.hourlyFundingRate) : null;
  const shown = annual === null ? null : formatAnnualPercent(annual);
  const costs = shown !== null && shown.startsWith("-");
  const earns = shown !== null && !costs && shown !== "0%";

  return (
    <div className="flex flex-col gap-10">
      <dl className="grid gap-10 md:grid-cols-2 md:gap-12" aria-busy={market === null && !failed}>
        <Figure label="SOL price right now" value={market ? usd(market.markPriceMicroUsd) : null}>
          <p className="max-w-[420px] text-[15px] leading-relaxed text-forest-soft">
            The live price on Phoenix, the same one every latch is quoted from.
          </p>
        </Figure>
        <Figure label="Today's rate" value={shown} unit="a year">
          <p className="max-w-[420px] text-[15px] leading-relaxed text-forest-soft">
            About this much a year if this hour&apos;s rate held. Changes every hour and can turn negative.{" "}
            {costs && <span className="text-paper">Negative means latching costs a little right now instead of earning.</span>}
            {earns && <span className="text-paper">Positive means latched SOL earns a little each hour right now.</span>}
          </p>
        </Figure>
      </dl>

      <div className="flex flex-col gap-4 text-[14px] leading-relaxed text-forest-soft md:flex-row md:items-center md:justify-between">
        {odds ? (
          <p className="max-w-[640px]">
            On Kalshi, traders put <span className="tabular font-semibold text-paper">{chance(odds.probabilityPercent)}</span> on SOL being at{" "}
            <span className="tabular font-semibold text-paper">{usd(odds.strikeMicroUsd, { cents: false })}</span> or higher by{" "}
            {closeFormat.format(Date.parse(odds.closesAt))}.{" "}
            <a href={odds.url} target="_blank" rel="noreferrer" className="underline decoration-white/30 underline-offset-4 hover:decoration-white focus-visible:outline-mint">
              See the market
            </a>
            . Information, not advice.
          </p>
        ) : (
          <span />
        )}
        <p className="tabular flex-none">
          {failed ? "Phoenix is not answering right now." : at ? `Updated ${timeFormat.format(at)}` : "Loading from Phoenix"}
        </p>
      </div>
    </div>
  );
}
