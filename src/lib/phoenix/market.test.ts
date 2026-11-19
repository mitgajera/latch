import type { CollateralAssetMetadata } from "@ellipsis-labs/rise";
import { describe, expect, it } from "vitest";
import { collateralHeadroom, toLiveMarket } from "./market";
import fixture from "./fixtures/sol-market.json";

const settings = { builderFeeBps: 5n, slippageBps: 50n };

const solAsset = (overrides: Partial<NonNullable<CollateralAssetMetadata["spot"]>> = {}) =>
  ({
    ...fixture.solAsset,
    spot: { ...fixture.solAsset.spot, ...overrides },
  }) as unknown as CollateralAssetMetadata;

describe("toLiveMarket with Phoenix's real SOL data", () => {
  const live = toLiveMarket(fixture.market, solAsset(), fixture.stats, settings);

  it("maps lots, leverage, maintenance and collateral weight", () => {
    expect(live.base.baseLotLamports).toBe(10_000_000n);
    expect(live.base.maxLeverage).toBe(25n);
    expect(live.base.maintenanceBps).toBe(5_000n);
    expect(live.base.collateralWeightBps).toBe(8_000n);
    expect(live.tiers[0]).toEqual({ upperBoundBaseLots: 32_164_684n, maxLeverage: 25n });
  });

  it("rounds the 3.5 bps taker fee up to a whole bps", () => {
    expect(live.base.takerFeeBps).toBe(4n);
    expect(live.base.builderFeeBps).toBe(5n);
  });

  it("uses Phoenix's maximum liquidation discount as the conversion cost", () => {
    expect(live.base.conversionDiscountBps).toBe(150n);
  });

  it("converts prices and funding without float noise", () => {
    expect(live.markPriceMicroUsd).toBe(74_910_000n);
    expect(live.indexPriceMicroUsd).toBe(74_920_000n);
    expect(live.hourlyFundingRate).toBe(12_465_699n);
  });

  it("caps headroom by both the per-trader and the global limit", () => {
    expect(collateralHeadroom(live, 0n)).toBe(1_000_000_000_000n);
    expect(collateralHeadroom(live, 999_000_000_000n)).toBe(1_000_000_000n);
    expect(collateralHeadroom(live, 2_000_000_000_000n)).toBe(0n);
    const nearlyFull = toLiveMarket(
      fixture.market,
      solAsset({ currGlobalBalance: "49999500000000" } as never),
      fixture.stats,
      settings,
    );
    expect(collateralHeadroom(nearlyFull, 0n)).toBe(500_000_000n);
  });
});

describe("toLiveMarket guards", () => {
  it("refuses when SOL collateral is inactive or missing", () => {
    expect(() => toLiveMarket(fixture.market, solAsset({ isActive: false }), fixture.stats, settings)).toThrow(
      /not active/,
    );
    expect(() =>
      toLiveMarket(fixture.market, { ...fixture.solAsset, spot: null } as unknown as CollateralAssetMetadata, fixture.stats, settings),
    ).toThrow(/not active/);
  });

  it("refuses a market with no leverage tiers", () => {
    expect(() => toLiveMarket({ ...fixture.market, leverageTiers: [] }, solAsset(), fixture.stats, settings)).toThrow(
      /leverage tiers/,
    );
  });
});
