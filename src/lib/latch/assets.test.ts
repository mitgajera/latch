import { describe, expect, it } from "vitest";
import { buildAssetList, pickerSymbols, readCollaterals, readMarkets, readStats, type StatsInfo } from "./assets";

const logo = (s: string) => `https://phoenixcdn.trade/logos/${s}/abc.svg`;
const MARKETS_JSON = [
  { symbol: "MSFT", assetId: 48, marketStatus: "active", metadata: { name: "Microsoft", logoUri: logo("MSFT") } },
  { symbol: "SOL", assetId: 0, marketStatus: "active", metadata: { name: "Solana", logoUri: logo("SOL") } },
  { symbol: "BTC", assetId: 1, marketStatus: "active", metadata: { name: "Bitcoin", logoUri: logo("BTC") } },
  { symbol: "ETH", assetId: 2, marketStatus: "active", metadata: { name: "Ethereum", logoUri: "https://evil.example/x.svg" } },
  { symbol: "HYPE", assetId: 4, marketStatus: "active", metadata: { name: "Hyperliquid", logoUri: logo("HYPE") } },
  { symbol: "ZEC", assetId: 9, marketStatus: "active", metadata: { name: "Zcash" } },
  { symbol: "XRP", assetId: 12, marketStatus: "active", metadata: { name: "Ripple" } },
  { symbol: "JUP", assetId: 13, marketStatus: "paused", metadata: { name: "Jupiter" } },
  { symbol: "bad symbol!", assetId: 3, marketStatus: "active" },
];

const COLLATERAL_JSON = {
  assets: [
    { symbol: "USDC", decimals: 6 },
    { symbol: "SOL", decimals: 9, spot: { isActive: true, perpAssetIndex: 0 } },
    { symbol: "cbBTC", decimals: 8, spot: { isActive: true, perpAssetIndex: 1 } },
    { symbol: "wETH", decimals: 8, spot: { isActive: true, perpAssetIndex: 2 } },
    { symbol: "wHYPE", decimals: 9, spot: { isActive: true, perpAssetIndex: 4 } },
    { symbol: "wOFF", decimals: 9, spot: { isActive: false, perpAssetIndex: 48 } },
  ],
};

describe("readers", () => {
  it("keeps active markets with safe symbols and only Phoenix-hosted logos", () => {
    const markets = readMarkets(MARKETS_JSON);
    expect(markets.map((m) => m.symbol)).toEqual(["MSFT", "SOL", "BTC", "ETH", "HYPE", "ZEC", "XRP"]);
    expect(markets.find((m) => m.symbol === "ETH")!.logoUrl).toBeNull();
    expect(markets.find((m) => m.symbol === "BTC")!.logoUrl).toBe(logo("BTC"));
    expect(readMarkets({ nope: 1 })).toEqual([]);
  });

  it("keeps active spot collaterals only", () => {
    expect(readCollaterals(COLLATERAL_JSON).map((c) => c.symbol)).toEqual(["SOL", "cbBTC", "wETH", "wHYPE"]);
    expect(readCollaterals(null)).toEqual([]);
  });

  it("reads price, the day's move and the yearly rate from market stats", () => {
    expect(readStats({ mark_price: 60748, prev_day_mark_price: 60041, annualized_funding_rate: 10.9593731481 })).toEqual({
      priceMicroUsd: 60_748_000_000n,
      change24hBps: 118,
      annualRatePercent: 11,
    });
    expect(readStats({ mark_price: 69.009, annualized_funding_rate: -1.46 })).toEqual({ priceMicroUsd: 69_009_000n, change24hBps: null, annualRatePercent: -1.5 });
    expect(readStats({ mark_price: 0 })).toBeNull();
    expect(readStats("x")).toBeNull();
  });
});

describe("buildAssetList", () => {
  const markets = readMarkets(MARKETS_JSON);
  const collaterals = readCollaterals(COLLATERAL_JSON);
  const stat = (price: number): StatsInfo => ({ priceMicroUsd: BigInt(price * 1e6), change24hBps: 0, annualRatePercent: 10 });

  it("shows exactly the five picker assets, in order, skipping any Phoenix does not list", () => {
    expect(pickerSymbols(markets)).toEqual(["SOL", "BTC", "ETH", "ZEC", "HYPE"]);
    expect(pickerSymbols(markets.filter((m) => m.symbol !== "ZEC"))).toEqual(["SOL", "BTC", "ETH", "HYPE"]);
  });

  it("marks SOL live, other collateral-backed assets soon and the rest unsupported", () => {
    const stats = new Map([
      ["SOL", stat(73)],
      ["BTC", stat(60748)],
      ["ETH", stat(2400)],
      ["ZEC", stat(400)],
      ["HYPE", stat(69)],
    ]);
    const list = buildAssetList(markets, collaterals, stats);
    expect(list.map((a) => [a.symbol, a.status, a.collateralSymbol])).toEqual([
      ["SOL", "live", "SOL"],
      ["BTC", "soon", "cbBTC"],
      ["ETH", "soon", "wETH"],
      ["ZEC", "unsupported", null],
      ["HYPE", "soon", "wHYPE"],
    ]);
    expect(list[1].name).toBe("Bitcoin");
  });

  it("keeps an asset whose price did not load, without a price", () => {
    const list = buildAssetList(markets, collaterals, new Map([["BTC", stat(60748)]]));
    expect(list.map((a) => a.symbol)).toEqual(["SOL", "BTC", "ETH", "ZEC", "HYPE"]);
    expect(list[0]).toMatchObject({ symbol: "SOL", status: "live", priceMicroUsd: null, change24hBps: null });
    expect(list[1].priceMicroUsd).toBe(60_748_000_000n);
  });
});
