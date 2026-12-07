"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { api, type MarketSummary } from "@/lib/client/api";
import { change24hBps } from "@/lib/client/change";

// One live market feed for the whole landing page: the hero, the proof strip and the live numbers
// all read it, so the page asks Phoenix once every 30 seconds however many parts show a price.

const REFRESH_MS = 30_000;

export interface MarketState {
  market: MarketSummary | null;
  // When the last answer arrived, in ms.
  at: number | null;
  // True while the latest attempt failed and nothing has loaded yet.
  failed: boolean;
}

const EMPTY: MarketState = { market: null, at: null, failed: false };
let state: MarketState = EMPTY;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function publish(next: MarketState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function load() {
  api
    .market()
    .then((market) => publish({ market, at: Date.now(), failed: false }))
    .catch(() => publish({ ...state, failed: state.market === null }));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (timer === null) {
    load();
    timer = setInterval(load, REFRESH_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useMarket(): MarketState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}

// The SOL price in dollars, or null until it loads.
export function solPrice(market: MarketSummary | null): number | null {
  const price = market ? Number(market.markPriceMicroUsd) / 1e6 : 0;
  return price > 0 ? price : null;
}

const HISTORY_REFRESH_MS = 10 * 60_000;

// SOL's move over the last day in basis points, from Phoenix hourly closes and the live price.
export function useDayChange(priceMicroUsd: string | null): number | null {
  const [hourly, setHourly] = useState<number[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .history()
        .then((history) => alive && setHourly(history.points.map(([, price]) => Number(price) / 1e6)))
        .catch(() => {});
    load();
    const timer = setInterval(load, HISTORY_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return change24hBps(hourly, priceMicroUsd);
}
