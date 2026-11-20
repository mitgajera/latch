import { describe, expect, it } from "vitest";
import { DEFAULT_HISTORY_RANGE, HISTORY_RANGES, isHistoryRange, parseHistoryRange, toPricePoints } from "./history";

describe("parseHistoryRange", () => {
  it("keeps the 7 day default when no range is given", () => {
    expect(parseHistoryRange(null)).toBe(DEFAULT_HISTORY_RANGE);
    expect(DEFAULT_HISTORY_RANGE).toBe("7d");
  });

  it("accepts each supported range", () => {
    expect(parseHistoryRange("7d")).toBe("7d");
    expect(parseHistoryRange("30d")).toBe("30d");
    expect(parseHistoryRange("90d")).toBe("90d");
  });

  it("refuses anything else", () => {
    for (const value of ["", "1d", "7D", " 7d", "365d", "toString", "__proto__", "constructor"]) {
      expect(() => parseHistoryRange(value)).toThrow(RangeError);
    }
    expect(isHistoryRange(7)).toBe(false);
  });
});

describe("HISTORY_RANGES", () => {
  it("only asks Phoenix for timeframes it serves", () => {
    for (const { timeframe } of Object.values(HISTORY_RANGES)) expect(["1h", "4h", "1d"]).toContain(timeframe);
  });

  it("covers the whole range with each request", () => {
    const hours = { "1h": 1, "4h": 4, "1d": 24 } as const;
    const days = { "7d": 7, "30d": 30, "90d": 90 } as const;
    for (const [range, { timeframe, limit }] of Object.entries(HISTORY_RANGES)) {
      expect(limit * hours[timeframe]).toBe(days[range as keyof typeof days] * 24);
      expect(limit).toBeLessThanOrEqual(2_500);
    }
  });
});

describe("toPricePoints", () => {
  it("converts closes to micro-USD, oldest first", () => {
    expect(
      toPricePoints([
        { time: 2_000, close: 72.11 },
        { time: 1_000, close: 94.55 },
      ]),
    ).toEqual([
      [1_000, 94_550_000n],
      [2_000, 72_110_000n],
    ]);
  });

  it("skips closes that are not usable prices", () => {
    expect(
      toPricePoints([
        { time: 1_000, close: Number.NaN },
        { time: 2_000, close: 0 },
        { time: 3_000, close: -1 },
        { time: Number.POSITIVE_INFINITY, close: 70 },
        { time: 4_000, close: 70.5 },
      ]),
    ).toEqual([[4_000, 70_500_000n]]);
  });
});
