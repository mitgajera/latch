import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getCandles = vi.hoisted(() => vi.fn());

vi.mock("./env", () => ({
  serverConfig: () => ({ rpcUrl: "http://localhost:8899", builderFeeBps: 0n, slippageBps: 0n }),
}));

vi.mock("@/lib/phoenix/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/phoenix/client")>()),
  createLatchPhoenixContext: () => ({ phoenix: { api: { candles: () => ({ getCandles }) } } }),
}));

vi.mock("@/lib/phoenix/market", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/phoenix/market")>()),
  loadLiveMarket: async () => ({}),
}));

// The service keeps its caches in module state, so each test loads a fresh copy.
async function loadService() {
  vi.resetModules();
  return import("./latch-service");
}

beforeEach(() => {
  getCandles.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("priceHistory", () => {
  it("asks Phoenix for the timeframe of each range", async () => {
    getCandles.mockResolvedValue([{ time: 1_000, close: 72.5 }]);
    const { priceHistory } = await loadService();
    expect(await priceHistory()).toEqual({ points: [[1_000, 72_500_000n]] });
    await priceHistory("90d");
    expect(getCandles.mock.calls.map(([, query]) => query)).toEqual([
      { timeframe: "1h", limit: 168 },
      { timeframe: "4h", limit: 540 },
    ]);
  });

  it("caches an empty answer until it goes stale", async () => {
    getCandles.mockResolvedValue([]);
    const { priceHistory } = await loadService();
    expect(await priceHistory("30d")).toEqual({ points: [] });
    expect(await priceHistory("30d")).toEqual({ points: [] });
    expect(getCandles).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_001);
    await priceHistory("30d");
    expect(getCandles).toHaveBeenCalledTimes(2);
  });

  it("shares one Phoenix request between requests that arrive together", async () => {
    getCandles.mockResolvedValue([{ time: 1_000, close: 70 }]);
    const { priceHistory } = await loadService();
    await Promise.all([priceHistory("7d"), priceHistory("7d"), priceHistory("7d")]);
    expect(getCandles).toHaveBeenCalledTimes(1);
  });

  it("does not cache a failed request", async () => {
    getCandles.mockRejectedValueOnce(new Error("Phoenix is down")).mockResolvedValue([{ time: 1_000, close: 70 }]);
    const { priceHistory } = await loadService();
    await expect(priceHistory("7d")).rejects.toThrow("Phoenix is down");
    expect(await priceHistory("7d")).toEqual({ points: [[1_000, 70_000_000n]] });
    expect(getCandles).toHaveBeenCalledTimes(2);
  });
});
