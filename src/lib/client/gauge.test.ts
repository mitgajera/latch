import { afterEach, describe, expect, it, vi } from "vitest";
import { chanceBelow, dropChance, dropPercentText, fetchGauge, parseGauge, type GaugeJson } from "./gauge";

const KALSHI = {
  source: "Kalshi",
  closesAt: "2026-12-06T22:00:00Z",
  ticker: "KXSOLD-26DEC0617",
  url: "https://kalshi.com/markets/kxsold/kxsold-26dec0617",
  points: [
    { strikeMicroUsd: "61000000", belowPercent: 24 },
    { strikeMicroUsd: "62000000", belowPercent: 47.5 },
  ],
} as const;

const POLYMARKET = {
  source: "Polymarket",
  closesAt: "2026-12-06T17:00:00Z",
  ticker: "solana-above-on-december-6-2026",
  url: "https://polymarket.com/event/solana-above-on-december-6-2026",
  points: [
    { strikeMicroUsd: "50000000", belowPercent: 2 },
    { strikeMicroUsd: "55000000", belowPercent: 6 },
    { strikeMicroUsd: "60000000", belowPercent: 30 },
  ],
} as const;

const GOOD = {
  available: true,
  price: "62100000",
  headline: "Traders see a 24% chance SOL closes below $61 today.",
  ...KALSHI,
  ladders: [KALSHI, POLYMARKET],
};

// An answer from before the server sent `source` and `ladders`.
const OLD = { available: true, price: "62100000", headline: GOOD.headline, closesAt: KALSHI.closesAt, ticker: KALSHI.ticker, url: KALSHI.url, points: KALSHI.points };

describe("parseGauge", () => {
  it("accepts a well-formed answer, with or without a price", () => {
    expect(parseGauge(GOOD)).toEqual(GOOD);
    expect(parseGauge({ ...GOOD, price: null })).toEqual({ ...GOOD, price: null });
  });

  it("reads an answer without ladders as one Kalshi ladder", () => {
    expect(parseGauge(OLD)).toEqual({ ...OLD, source: "Kalshi", ladders: [KALSHI] });
  });

  it("accepts Polymarket as the main ladder, linked to Polymarket only", () => {
    const main = { available: true, price: null, headline: "x", ...POLYMARKET, ladders: [POLYMARKET] };
    expect(parseGauge(main)).toEqual(main);
    expect(parseGauge({ ...main, url: "https://kalshi.com/markets/kxsold" })).toEqual({ available: false });
  });

  it("drops a malformed extra ladder on its own", () => {
    const bad = { ...POLYMARKET, url: "https://evil.example/" };
    expect(parseGauge({ ...GOOD, ladders: [KALSHI, bad] })).toEqual({ ...GOOD, ladders: [KALSHI] });
  });

  it("reads anything malformed as unavailable", () => {
    for (const bad of [
      null,
      "x",
      { available: false },
      { ...GOOD, url: "https://evil.example/" },
      { ...GOOD, source: "Elsewhere" },
      { ...GOOD, price: "-1" },
      { ...GOOD, closesAt: "soon" },
      { ...GOOD, headline: "" },
      { ...GOOD, points: [KALSHI.points[0]] },
      { ...GOOD, points: [KALSHI.points[0], { strikeMicroUsd: "62000000", belowPercent: 140 }] },
      { ...GOOD, points: [KALSHI.points[1], KALSHI.points[0]] },
      { ...GOOD, points: [KALSHI.points[0], { strikeMicroUsd: "62000000", belowPercent: 10 }] },
    ]) {
      expect(parseGauge(bad)).toEqual({ available: false });
    }
  });
});

describe("chanceBelow", () => {
  it("reads between the two nearest strikes and nowhere outside them", () => {
    expect(chanceBelow(POLYMARKET.points, 57.5)).toBeCloseTo(18);
    expect(chanceBelow(POLYMARKET.points, 55)).toBe(6);
    expect(chanceBelow(POLYMARKET.points, 49)).toBeNull();
    expect(chanceBelow(POLYMARKET.points, 61)).toBeNull();
  });
});

describe("dropChance", () => {
  const gauge = parseGauge(GOOD) as Extract<GaugeJson, { available: true }>;
  const before = Date.parse("2026-12-06T12:00:00Z");

  it("uses the first ladder that quotes the line", () => {
    // 10% under $62.10 is $55.89: below Kalshi's strikes, inside Polymarket's.
    expect(dropChance(gauge, 62_100_000n, 0.1, before)).toEqual({
      percent: expect.closeTo(6 + (0.89 / 5) * 24, 5),
      atMost: false,
      lineMicroUsd: 55_890_000n,
      source: "Polymarket",
      closesAt: POLYMARKET.closesAt,
      url: POLYMARKET.url,
    });
    // 1% under $62.10 is $61.48, inside Kalshi's strikes.
    expect(dropChance(gauge, 62_100_000n, 0.01, before)?.source).toBe("Kalshi");
  });

  it("gives an upper bound when the line sits under every strike", () => {
    expect(dropChance(gauge, 52_000_000n, 0.1, before)).toMatchObject({ percent: 2, atMost: true, source: "Polymarket" });
  });

  it("skips ladders that have closed", () => {
    const after = Date.parse("2026-12-06T18:00:00Z");
    expect(dropChance(gauge, 62_100_000n, 0.1, after)).toMatchObject({ percent: 24, atMost: true, source: "Kalshi" });
    expect(dropChance(gauge, 62_100_000n, 0.1, Date.parse("2026-12-07T00:00:00Z"))).toBeNull();
  });

  it("has nothing to say without a gauge or a price", () => {
    expect(dropChance({ available: false }, 62_100_000n, 0.1, before)).toBeNull();
    expect(dropChance(gauge, 0n, 0.1, before)).toBeNull();
  });
});

describe("dropPercentText", () => {
  it("keeps the odds short at the ends and marks an upper bound", () => {
    expect(dropPercentText({ percent: 0.4, atMost: false })).toBe("<1%");
    expect(dropPercentText({ percent: 12.4, atMost: false })).toBe("12%");
    expect(dropPercentText({ percent: 99.6, atMost: false })).toBe(">99%");
    expect(dropPercentText({ percent: 5.5, atMost: true })).toBe("<6%");
    expect(dropPercentText({ percent: 0.2, atMost: true })).toBe("<1%");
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
