import { describe, expect, it } from "vitest";
import { readAssets } from "./assets";

const btc = {
  symbol: "BTC",
  name: "Bitcoin",
  logoUrl: "https://phoenixcdn.trade/logos/BTC/x.svg",
  priceMicroUsd: "60578000000",
  change24hBps: 99,
  annualRatePercent: 10.9,
  status: "soon",
  collateralSymbol: "cbBTC",
};

describe("readAssets", () => {
  it("keeps well-formed assets", () => {
    expect(readAssets({ assets: [btc] })).toEqual([btc]);
  });

  it("drops foreign logos, bad prices, unknown statuses and junk", () => {
    expect(
      readAssets({
        assets: [
          { ...btc, logoUrl: "https://evil.example/x.svg" },
          { ...btc, priceMicroUsd: "-5" },
          { ...btc, status: "maybe" },
          { ...btc, symbol: "<script>" },
          null,
        ],
      }),
    ).toEqual([]);
    expect(readAssets({ assets: [{ ...btc, logoUrl: null, priceMicroUsd: null, change24hBps: null, annualRatePercent: null }] })).toHaveLength(1);
    expect(readAssets(null)).toEqual([]);
  });
});
