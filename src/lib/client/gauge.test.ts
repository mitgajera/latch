import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchGauge, parseGauge } from "./gauge";

const GOOD = {
  available: true,
  price: "62100000",
  closesAt: "2026-12-06T22:00:00Z",
  ticker: "KXSOLD-26DEC0617",
  url: "https://kalshi.com/markets/kxsold/kxsold-26dec0617",
  points: [
    { strikeMicroUsd: "61000000", belowPercent: 24 },
    { strikeMicroUsd: "62000000", belowPercent: 47.5 },
  ],
  headline: "Traders see a 24% chance SOL closes below $61 today.",
};

describe("parseGauge", () => {
  it("accepts a well-formed answer, with or without a price", () => {
    expect(parseGauge(GOOD)).toEqual(GOOD);
    expect(parseGauge({ ...GOOD, price: null })).toEqual({ ...GOOD, price: null });
  });

  it("reads anything malformed as unavailable", () => {
    for (const bad of [
      null,
      "x",
      { available: false },
      { ...GOOD, url: "https://evil.example/" },
      { ...GOOD, price: "-1" },
      { ...GOOD, closesAt: "soon" },
      { ...GOOD, headline: "" },
      { ...GOOD, points: [GOOD.points[0]] },
      { ...GOOD, points: [GOOD.points[0], { strikeMicroUsd: "62000000", belowPercent: 140 }] },
      { ...GOOD, points: [GOOD.points[1], GOOD.points[0]] },
      { ...GOOD, points: [GOOD.points[0], { strikeMicroUsd: "62000000", belowPercent: 10 }] },
    ]) {
      expect(parseGauge(bad)).toEqual({ available: false });
    }
  });
});

describe("fetchGauge", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    expect(await fetchGauge()).toEqual({ available: false });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    expect(await fetchGauge()).toEqual({ available: false });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(GOOD))));
    expect(await fetchGauge()).toEqual(GOOD);
  });
});
