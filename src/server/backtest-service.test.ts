import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCandles = vi.hoisted(() => vi.fn());
const getFundingRateHistory = vi.hoisted(() => vi.fn());

vi.mock("./latch-service", () => ({
  phoenixContext: () => ({ ctx: { phoenix: { api: { candles: () => ({ getCandles }), funding: () => ({ getFundingRateHistory }) } } } }),
  marketSummary: async () => ({ takerFeeBps: 4n, builderFeeBps: 1n }),
}));

const HOUR = 3_600_000;
const CPI_AT = Date.parse("2026-11-10T13:30:00Z");

// The service keeps its cache in module state, so each test loads a fresh copy.
async function loadService() {
  vi.resetModules();
  return import("./backtest-service");
}

beforeEach(() => {
  getCandles.mockReset();
  getFundingRateHistory.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-11-20T00:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  // Flat at $100 until the November CPI report, then $90.
  const start = CPI_AT - 48 * HOUR - 30 * 60_000;
  getCandles.mockResolvedValue(
    Array.from({ length: 96 }, (_, i) => ({ time: start + i * HOUR, close: start + (i + 1) * HOUR <= CPI_AT ? 100 : 90 })),
  );
  getFundingRateHistory.mockImplementation(async (_symbol: string, { startTime }: { startTime: number }) => ({
    rates: Array.from({ length: 4 }, (_, i) => ({ timestamp: (startTime + (i + 1) * HOUR) / 1000, fundingRatePercentage: "0.001" })),
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("shieldBacktest", () => {
  it("backtests every past event the hourly history covers", async () => {
    const { shieldBacktest } = await loadService();
    const result = await shieldBacktest(1_000_000_000n);
    expect(getCandles).toHaveBeenCalledWith("SOL", { timeframe: "1h", limit: 2_200 });
    expect(result.feeBps).toBe(5n);
    expect(result.rows.map((row) => row.eventId)).toEqual(["inflation-2026-10"]);
    const [row] = result.rows;
    expect(row.keptMicroUsd).toBe(100_000_000n);
    expect(row.plainMicroUsd).toBe(90_000_000n);
    expect(row.feesMicroUsd).toBe(50_000n + 45_000n);
    // $100 x 0.001% an hour for 2.5 hours.
    expect(row.earningsMicroUsd).toBe(2_500n);
    expect(result.totals.swingsAvoidedMicroUsd).toBe(10_000_000n);
  });

  it("asks for each event's rates in milliseconds around its window", async () => {
    const { shieldBacktest } = await loadService();
    await shieldBacktest(1_000_000_000n);
    const windows = getFundingRateHistory.mock.calls.map(([, query]) => query);
    expect(windows).toContainEqual({ startTime: CPI_AT - 90 * 60_000, endTime: CPI_AT + 3 * HOUR, limit: 12 });
  });

  it("leaves earnings out when the rates fail, and keeps the rest", async () => {
    getFundingRateHistory.mockRejectedValue(new Error("down"));
    const { shieldBacktest } = await loadService();
    const result = await shieldBacktest(1_000_000_000n);
    expect(result.rows[0].earningsMicroUsd).toBeNull();
    expect(result.totals.earningsMissing).toBe(1);
  });

  it("reuses the Phoenix answers for other amounts within the cache time", async () => {
    const { shieldBacktest } = await loadService();
    await shieldBacktest(1_000_000_000n);
    const two = await shieldBacktest(2_000_000_000n);
    expect(getCandles).toHaveBeenCalledTimes(1);
    expect(two.rows[0].keptMicroUsd).toBe(200_000_000n);
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await shieldBacktest(1_000_000_000n);
    expect(getCandles).toHaveBeenCalledTimes(2);
  });

  it("does not keep a failed load", async () => {
    getCandles.mockRejectedValueOnce(new Error("down"));
    const { shieldBacktest } = await loadService();
    await expect(shieldBacktest(1_000_000_000n)).rejects.toThrow("down");
    expect((await shieldBacktest(1_000_000_000n)).rows).toHaveLength(1);
  });
});

describe("parseBacktestLamports", () => {
  it("defaults to 1 SOL and checks the amount", async () => {
    const { parseBacktestLamports } = await loadService();
    expect(parseBacktestLamports(null)).toBe(1_000_000_000n);
    expect(parseBacktestLamports("2500000000")).toBe(2_500_000_000n);
    expect(parseBacktestLamports("100000000000000")).toBe(100_000_000_000_000n);
    for (const bad of ["0", "-1", "1.5", "abc", "", "0100", "100000000000001"]) {
      expect(() => parseBacktestLamports(bad)).toThrow();
    }
  });
});
