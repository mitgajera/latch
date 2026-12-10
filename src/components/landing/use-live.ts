"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { upcomingEvents, type MarketEvent } from "@/lib/events/calendar";
import { dropChance, fetchGauge, type GaugeSource } from "@/lib/client/gauge";
import { fetchProof, type ProofEntryJson } from "@/lib/client/proof";
import { fetchBacktest, type BacktestJson } from "@/lib/client/backtest";
import { api } from "@/lib/client/api";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const GAUGE_REFRESH_MS = 60_000;

// The time to the minute, in the browser only, so countdowns render after hydration and never stale.
function subscribeMinute(onTick: () => void) {
  const timer = setInterval(onTick, 15_000);
  return () => clearInterval(timer);
}
const readMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;

export function useMinute(): number | null {
  return useSyncExternalStore(subscribeMinute, readMinute, () => null);
}

// The next Fed decision, or the next CPI report when no Fed date is on the calendar.
export function nextMoment(now: number): MarketEvent | null {
  const upcoming = upcomingEvents(now, 6);
  return upcoming.find((event) => event.kind === "rates") ?? upcoming[0] ?? null;
}

export function momentName(event: MarketEvent): string {
  return event.kind === "rates" ? "Fed decision" : "CPI report";
}

export function shortLeft(at: number, now: number): string {
  const left = Math.max(0, at - now);
  if (left >= DAY) return `${Math.floor(left / DAY)}d ${Math.floor((left % DAY) / HOUR)}h`;
  if (left >= HOUR) return `${Math.floor(left / HOUR)}h ${Math.floor((left % HOUR) / MINUTE)}m`;
  return `${Math.max(1, Math.floor(left / MINUTE))}m`;
}

export interface DropOdds {
  // The market's chance SOL closes below `strikeMicroUsd`, 10% under today's price, at the market's close.
  percent: number;
  // True when 10% under sits below every quoted strike, so the chance is at most `percent`.
  atMost: boolean;
  strikeMicroUsd: bigint;
  closesAt: number;
  source: GaugeSource;
  url: string;
}

// The chance of a 10% fall by the next SOL close, read the same way as on Home, from Kalshi or
// Polymarket. Null while loading or when no market can be read.
export function useDropOdds(): DropOdds | null {
  const [odds, setOdds] = useState<DropOdds | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      fetchGauge(controller.signal).then((gauge) => {
        if (controller.signal.aborted) return;
        const chance = gauge.available && gauge.price ? dropChance(gauge, BigInt(gauge.price), 0.1, Date.now()) : null;
        setOdds(
          chance && {
            percent: chance.percent,
            atMost: chance.atMost,
            strikeMicroUsd: chance.lineMicroUsd,
            closesAt: Date.parse(chance.closesAt),
            source: chance.source,
            url: chance.url,
          },
        );
      });
    load();
    const timer = setInterval(load, GAUGE_REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  return odds;
}

// The latest latch, unlatch and settle moves Latch has made on mainnet. Null while loading, [] on failure.
export function useRecentMoves(count: number): ProofEntryJson[] | null {
  const [moves, setMoves] = useState<ProofEntryJson[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetchProof(controller.signal)
      .then((proof) => setMoves(proof.recent.filter((entry) => entry.kind !== "setup").slice(0, count)))
      .catch(() => !controller.signal.aborted && setMoves([]));
    return () => controller.abort();
  }, [count]);
  return moves;
}

let backtest: Promise<BacktestJson> | null = null;

// The Event Shield backtest for 1 SOL over the last moments, read once per page.
export function useBacktest(): BacktestJson | null {
  const [data, setData] = useState<BacktestJson | null>(null);
  useEffect(() => {
    let alive = true;
    backtest ??= fetchBacktest(1_000_000_000n).catch((error) => {
      backtest = null;
      throw error;
    });
    backtest.then((result) => alive && setData(result)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return data;
}

// The lowest and highest yearly rate across the staked tokens, as "4.8 to 5.7%". Null until read, or when
// none could be.
export function useStakeYieldRange(): string | null {
  const [range, setRange] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .stakeYields()
      .then(({ tokens }) => {
        const rates = tokens.map((token) => token.yearlyRate).filter((rate): rate is number => rate !== null);
        if (!alive || rates.length === 0) return;
        const low = (Math.min(...rates) * 100).toFixed(1);
        const high = (Math.max(...rates) * 100).toFixed(1);
        setRange(low === high ? `${low}%` : `${low} to ${high}%`);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return range;
}
