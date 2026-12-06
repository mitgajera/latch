import { describe, expect, it } from "vitest";
import { EVENTS, type MarketEvent } from "@/lib/events/calendar";
import {
  BACKTEST_LOOKBACK_MS,
  backtestEvent,
  backtestEvents,
  backtestWindow,
  earningsInWindow,
  priceAt,
  runBacktest,
  SHIELD_HOLD_AFTER_MS,
  SHIELD_LEAD_MS,
  totalsOf,
  type BacktestInput,
  type HourlyRatePoint,
} from "./backtest";

const SOL = 1_000_000_000n;
const USD = 1_000_000n;
const MIN = 60_000;
const HOUR = 60 * MIN;

function event(id: string, iso: string, kind: MarketEvent["kind"] = "inflation"): MarketEvent {
  return { id, kind, title: "t", at: Date.parse(iso), detail: "", tentative: false, kalshiEvent: "" };
}

// Hourly candles [open time, close] from `startIso`, one per price.
function candles(startIso: string, prices: number[]): [number, bigint][] {
  const start = Date.parse(startIso);
  return prices.map((price, i) => [start + i * HOUR, BigInt(Math.round(price * 1_000_000))]);
}

// Hourly rates stamped at the end of each hour, as Phoenix does (a second late).
function rates(startIso: string, percents: number[]): HourlyRatePoint[] {
  const start = Date.parse(startIso);
  return percents.map((percentPerHour, i) => ({ timestamp: (start + (i + 1) * HOUR) / 1000 + 1, percentPerHour }));
}

describe("backtestWindow", () => {
  it("latches 30 minutes before and unlatches two hours after, like Event Shield", () => {
    const at = Date.parse("2026-09-11T12:30:00Z");
    expect(SHIELD_LEAD_MS).toBe(30 * MIN);
    expect(SHIELD_HOLD_AFTER_MS).toBe(2 * HOUR);
    expect(backtestWindow(at)).toEqual({ lockAt: at - 30 * MIN, unlockAt: at + 2 * HOUR });
  });
});

describe("backtestEvents", () => {
  const now = Date.parse("2026-12-06T16:00:00Z");

  it("keeps the past 90 days of real calendar events whose windows have ended, oldest first", () => {
    expect(backtestEvents(EVENTS, now).map((e) => e.id)).toEqual([
      "inflation-2026-08",
      "rates-2026-09-15",
      "inflation-2026-09",
      "rates-2026-10-27",
      "inflation-2026-10",
    ]);
  });

  it("leaves out an event whose window is still open", () => {
    const at = now - HOUR;
    expect(backtestEvents([event("open", new Date(at).toISOString())], now)).toEqual([]);
    expect(backtestEvents([event("done", new Date(now - 2 * HOUR).toISOString())], now)).toHaveLength(1);
  });

  it("leaves out an event whose latch would have started before the lookback", () => {
    const edge = now - BACKTEST_LOOKBACK_MS + SHIELD_LEAD_MS;
    expect(backtestEvents([event("edge", new Date(edge).toISOString())], now)).toHaveLength(1);
    expect(backtestEvents([event("old", new Date(edge - 1).toISOString())], now)).toEqual([]);
  });
});

describe("priceAt", () => {
  const points = candles("2026-09-11T10:00:00Z", [100, 101, 102, 103]);

  it("takes the close of the candle that just finished", () => {
    // The 11:00 candle closes at 12:00.
    expect(priceAt(points, Date.parse("2026-09-11T12:00:00Z"))).toBe(101n * USD);
    expect(priceAt(points, Date.parse("2026-09-11T12:30:00Z"))).toBe(101n * USD);
    expect(priceAt(points, Date.parse("2026-09-11T12:59:59Z"))).toBe(101n * USD);
  });

  it("never reads a candle that had not closed yet", () => {
    expect(priceAt(points, Date.parse("2026-09-11T10:59:59Z"))).toBeNull();
    expect(priceAt(points, Date.parse("2026-09-11T11:00:00Z"))).toBe(100n * USD);
  });

  it("tolerates one missing candle but not a longer gap", () => {
    const last = Date.parse("2026-09-11T14:00:00Z");
    expect(priceAt(points, last + 2 * HOUR)).toBe(103n * USD);
    expect(priceAt(points, last + 2 * HOUR + 1)).toBeNull();
  });

  it("is null for empty history or a bad price", () => {
    expect(priceAt([], Date.now())).toBeNull();
    expect(priceAt([[0, 0n]], HOUR)).toBeNull();
  });
});

describe("earningsInWindow", () => {
  const window = backtestWindow(Date.parse("2026-09-11T12:30:00Z")); // 12:00 to 14:30

  it("prorates each hour by how much of it the latch was on", () => {
    // Hours ending 12:00 (outside), 13:00, 14:00 (whole), 15:00 (half).
    const r = rates("2026-09-11T11:00:00Z", [0.5, 0.001, 0.002, 0.004]);
    // $1,000 x (0.001% + 0.002% + 0.004% / 2) = $0.05
    expect(earningsInWindow(1_000n * USD, r, window)).toBe(50_000n);
  });

  it("is negative when a latch paid instead of earned", () => {
    const r = rates("2026-09-11T12:00:00Z", [-0.001, -0.001, -0.001]);
    expect(earningsInWindow(1_000n * USD, r, window)).toBe(-25_000n);
  });

  it("counts a repeated hour once", () => {
    const r = rates("2026-09-11T12:00:00Z", [0.001, 0.001, 0.001]);
    expect(earningsInWindow(1_000n * USD, [...r, r[0]], window)).toBe(25_000n);
  });

  it("is null when the rates cover too little of the window", () => {
    expect(earningsInWindow(1_000n * USD, [], window)).toBeNull();
    expect(earningsInWindow(1_000n * USD, rates("2026-09-11T12:00:00Z", [0.001, 0.001]), window)).toBeNull();
  });

  it("skips rates that are not numbers", () => {
    const r = [...rates("2026-09-11T12:00:00Z", [0.001, 0.001, 0.001]), { timestamp: Number.NaN, percentPerHour: 9 }];
    expect(earningsInWindow(1_000n * USD, r, window)).toBe(25_000n);
  });
});

describe("backtestEvent", () => {
  const cpi = event("cpi", "2026-09-11T12:30:00Z");
  // Hourly candles opening 10:00 to 15:00. The latch at 12:00 reads the 11:00 candle's close, and the
  // unlatch at 14:30 reads the 13:00 candle's close (at 14:00), since the next one closes at 15:00.
  const points = candles("2026-09-11T10:00:00Z", [99, 100, 104, 96, 90, 120]);
  const input: BacktestInput = {
    lamports: SOL,
    feeBps: 5n,
    points,
    rates: new Map([["cpi", rates("2026-09-11T12:00:00Z", [0.001, 0.001, 0.001])]]),
  };

  it("keeps the dollar value from the latch through the unlatch", () => {
    const row = backtestEvent(cpi, input);
    expect(row).not.toBeNull();
    expect(row!.lockPriceMicroUsd).toBe(100n * USD);
    expect(row!.unlockPriceMicroUsd).toBe(96n * USD);
    expect(row!.keptMicroUsd).toBe(100n * USD);
    expect(row!.plainMicroUsd).toBe(96n * USD);
    expect(row!.swingMicroUsd).toBe(4n * USD);
    expect(row!.changeBps).toBe(-400n);
  });

  it("charges the fee on latching and on unlatching, rounded up", () => {
    // 5 bps of $100 and of $96.
    expect(backtestEvent(cpi, input)!.feesMicroUsd).toBe(50_000n + 48_000n);
    // SOL / 7: $14.285714 and $13.714285, so 7142.857 and 6857.14 round up.
    expect(backtestEvent(cpi, { ...input, lamports: SOL / 7n })!.feesMicroUsd).toBe(7_143n + 6_858n);
  });

  it("adds the hourly earnings on the latched value", () => {
    expect(backtestEvent(cpi, input)!.earningsMicroUsd).toBe(2_500n);
    expect(backtestEvent(cpi, { ...input, rates: new Map() })!.earningsMicroUsd).toBeNull();
  });

  it("scales with the amount", () => {
    const row = backtestEvent(cpi, { ...input, lamports: 25n * SOL / 10n })!;
    expect(row.swingMicroUsd).toBe(10n * USD);
    expect(row.keptMicroUsd).toBe(250n * USD);
  });

  it("is null when the history misses the window", () => {
    expect(backtestEvent(cpi, { ...input, points: points.slice(0, 2) })).toBeNull();
    expect(backtestEvent(cpi, { ...input, points: points.slice(2) })).toBeNull();
  });

  it("rejects a bad amount or fee", () => {
    expect(() => backtestEvent(cpi, { ...input, lamports: 0n })).toThrow(RangeError);
    expect(() => backtestEvent(cpi, { ...input, feeBps: -1n })).toThrow(RangeError);
    expect(() => backtestEvent(cpi, { ...input, feeBps: 10_000n })).toThrow(RangeError);
  });
});

describe("totalsOf and runBacktest", () => {
  const base = { kind: "inflation" as const, at: 0, lockAt: 0, unlockAt: 0, lockPriceMicroUsd: 1n, unlockPriceMicroUsd: 1n, changeBps: 0n, keptMicroUsd: 0n, plainMicroUsd: 0n };

  it("adds swings both ignoring and keeping direction, and nets earnings from fees", () => {
    const totals = totalsOf([
      { ...base, eventId: "a", swingMicroUsd: 4n * USD, feesMicroUsd: 100_000n, earningsMicroUsd: 2_000n },
      { ...base, eventId: "b", swingMicroUsd: -3n * USD, feesMicroUsd: 90_000n, earningsMicroUsd: -1_000n },
      { ...base, eventId: "c", swingMicroUsd: 1n * USD, feesMicroUsd: 80_000n, earningsMicroUsd: null },
    ]);
    expect(totals).toEqual({
      events: 3,
      swingsAvoidedMicroUsd: 8n * USD,
      netMicroUsd: 2n * USD,
      feesMicroUsd: 270_000n,
      earningsMicroUsd: 1_000n,
      costMicroUsd: 269_000n,
      earningsMissing: 1,
    });
  });

  it("is all zero with no events", () => {
    expect(totalsOf([])).toEqual({
      events: 0,
      swingsAvoidedMicroUsd: 0n,
      netMicroUsd: 0n,
      feesMicroUsd: 0n,
      earningsMicroUsd: 0n,
      costMicroUsd: 0n,
      earningsMissing: 0,
    });
  });

  it("runs every covered event in the lookback and skips the rest", () => {
    const now = Date.parse("2026-09-20T00:00:00Z");
    const covered = event("covered", "2026-09-11T12:30:00Z");
    const missing = event("missing", "2026-09-15T12:30:00Z");
    const future = event("future", "2026-09-25T12:30:00Z");
    const result = runBacktest([future, missing, covered], now, {
      lamports: SOL,
      feeBps: 0n,
      points: candles("2026-09-11T10:00:00Z", [99, 100, 104, 96, 90, 120]),
      rates: new Map(),
    });
    expect(result.rows.map((r) => r.eventId)).toEqual(["covered"]);
    expect(result.totals.events).toBe(1);
    expect(result.totals.earningsMissing).toBe(1);
  });
});
