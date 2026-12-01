import type { MarketSummary } from "@/lib/client/api";

// Live figures older than this are no longer shown as current: with a refresh every 30 seconds, it
// takes several missed refreshes in a row to get here.
export const MAX_MARKET_AGE_MS = 120_000;

export type MarketState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; market: MarketSummary; fetchedAt: number };

export function isFresh(fetchedAt: number, now: number, maxAgeMs = MAX_MARKET_AGE_MS): boolean {
  return now - fetchedAt <= maxAgeMs;
}

// Keeps the last good figures through a few failed or slow refreshes, then stops presenting them as
// current once they pass the age limit.
export function expireIfStale(state: MarketState, now: number, maxAgeMs = MAX_MARKET_AGE_MS): MarketState {
  if (state.status === "ready" && !isFresh(state.fetchedAt, now, maxAgeMs)) return { status: "error" };
  return state;
}

// A failed refresh: before any success there is nothing to show; after one, the last good figures stay
// only while they are fresh.
export function afterFailedRefresh(state: MarketState, now: number, maxAgeMs = MAX_MARKET_AGE_MS): MarketState {
  if (state.status !== "ready") return { status: "error" };
  return expireIfStale(state, now, maxAgeMs);
}
