import { describe, expect, it } from "vitest";
import type { MarketSummary } from "@/lib/client/api";
import { MAX_MARKET_AGE_MS, afterFailedRefresh, expireIfStale, isFresh, type MarketState } from "./market-state";

const market = { hourlyFundingRate: "12491325" } as MarketSummary;
const ready = (fetchedAt: number): MarketState => ({ status: "ready", market, fetchedAt });

describe("isFresh", () => {
  it("accepts figures up to the age limit and rejects older ones", () => {
    expect(isFresh(1_000, 1_000)).toBe(true);
    expect(isFresh(1_000, 1_000 + MAX_MARKET_AGE_MS)).toBe(true);
    expect(isFresh(1_000, 1_001 + MAX_MARKET_AGE_MS)).toBe(false);
  });
});

describe("expireIfStale", () => {
  it("keeps fresh figures as they are", () => {
    const state = ready(0);
    expect(expireIfStale(state, 60_000)).toBe(state);
  });

  it("turns figures past the age limit into the unavailable state", () => {
    expect(expireIfStale(ready(0), MAX_MARKET_AGE_MS + 1)).toEqual({ status: "error" });
  });

  it("leaves loading and error alone", () => {
    expect(expireIfStale({ status: "loading" }, 10 ** 9)).toEqual({ status: "loading" });
    expect(expireIfStale({ status: "error" }, 10 ** 9)).toEqual({ status: "error" });
  });
});

describe("afterFailedRefresh", () => {
  it("shows the unavailable state when nothing was ever loaded", () => {
    expect(afterFailedRefresh({ status: "loading" }, 0)).toEqual({ status: "error" });
  });

  it("keeps the last good figures through a failure while they are fresh", () => {
    const state = ready(0);
    expect(afterFailedRefresh(state, 30_000)).toBe(state);
  });

  it("stops showing them once repeated failures pass the age limit", () => {
    expect(afterFailedRefresh(ready(0), MAX_MARKET_AGE_MS + 1)).toEqual({ status: "error" });
  });
});
