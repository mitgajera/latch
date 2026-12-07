"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { upcomingEvents, type MarketEvent } from "@/lib/events/calendar";
import { fetchGauge } from "@/lib/client/gauge";
import { fetchProof, type ProofEntryJson } from "@/lib/client/proof";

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
  // Kalshi's chance SOL closes below `strikeMicroUsd` at the market's close.
  percent: number;
  strikeMicroUsd: bigint;
  closesAt: number;
  url: string;
}

// The chance of a fall of about 10% by Kalshi's next SOL close: the highest quoted strike at or under
// 90% of the price. Null while loading, when Kalshi cannot be read, or when no strike sits that low.
export function useDropOdds(): DropOdds | null {
  const [odds, setOdds] = useState<DropOdds | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      fetchGauge(controller.signal).then((gauge) => {
        if (controller.signal.aborted) return;
        if (!gauge.available || !gauge.price || !(Date.parse(gauge.closesAt) > Date.now())) return setOdds(null);
        const line = (BigInt(gauge.price) * 9n) / 10n;
        const under = gauge.points.filter((p) => BigInt(p.strikeMicroUsd) <= line);
        const point = under[under.length - 1];
        setOdds(point ? { percent: point.belowPercent, strikeMicroUsd: BigInt(point.strikeMicroUsd), closesAt: Date.parse(gauge.closesAt), url: gauge.url } : null);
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
