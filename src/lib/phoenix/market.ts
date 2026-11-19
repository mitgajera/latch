import type {
  CollateralAssetMetadata,
  ExchangeMarketConfig,
  LatestMarketStatsResponse,
} from "@ellipsis-labs/rise";
import type { CollateralCurve, LeverageTier, MarketParams } from "@/lib/latch/market";
import { hourlyRateFromPercent } from "@/lib/latch/funding";
import { floorScaled } from "@/lib/latch/units";
import { SOL_SYMBOL, type LatchPhoenixContext } from "./client";

export interface LatchSettings {
  builderFeeBps: bigint;
  slippageBps: bigint;
}

export interface LiveMarket {
  base: MarketParams;
  tiers: LeverageTier[];
  curve: CollateralCurve;
  markPriceMicroUsd: bigint;
  indexPriceMicroUsd: bigint;
  hourlyFundingRate: bigint;
  maxPerTraderLamports: bigint;
  globalHeadroomLamports: bigint;
}

const ceilBps = (fraction: number) => -floorScaled(-fraction, 4);

export function toLiveMarket(
  market: Pick<ExchangeMarketConfig, "baseLotsDecimals" | "takerFee" | "leverageTiers" | "riskFactors">,
  solAsset: CollateralAssetMetadata,
  stats: Pick<LatestMarketStatsResponse, "mark_price" | "oracle_price" | "current_funding_rate">,
  settings: LatchSettings,
): LiveMarket {
  const spot = solAsset.spot;
  if (!spot || !spot.isActive) throw new Error("SOL collateral is not active on Phoenix");
  if (market.baseLotsDecimals < 0 || market.baseLotsDecimals > 9) {
    throw new RangeError("unexpected SOL base lot decimals");
  }

  const maintenanceBps = market.riskFactors.maintenanceBps ?? market.riskFactors.maintenance * 100;
  const tiers = market.leverageTiers.map((tier) => ({
    upperBoundBaseLots: BigInt(Math.trunc(tier.maxSizeBaseLots)),
    maxLeverage: BigInt(Math.trunc(tier.maxLeverage)),
  }));
  if (tiers.length === 0) throw new Error("SOL market has no leverage tiers");

  const maxPerTrader = BigInt(spot.maxPerTraderBalance);
  const maxGlobal = BigInt(spot.maxGlobalBalance);
  const currentGlobal = BigInt(spot.currGlobalBalance);

  return {
    base: {
      baseLotLamports: 10n ** BigInt(9 - market.baseLotsDecimals),
      maxLeverage: tiers[0].maxLeverage,
      maintenanceBps: BigInt(Math.round(maintenanceBps)),
      collateralWeightBps: 10_000n - BigInt(spot.minMarginDiscountBps),
      takerFeeBps: ceilBps(market.takerFee),
      builderFeeBps: settings.builderFeeBps,
      conversionDiscountBps: BigInt(spot.maxLiquidationDiscountBps),
      slippageBps: settings.slippageBps,
    },
    tiers,
    curve: {
      minDiscountBps: BigInt(spot.minMarginDiscountBps),
      maxDiscountBps: BigInt(spot.maxMarginDiscountBps),
      maxGlobalLamports: maxGlobal,
    },
    markPriceMicroUsd: floorScaled(stats.mark_price, 6),
    indexPriceMicroUsd: floorScaled(stats.oracle_price, 6),
    hourlyFundingRate: hourlyRateFromPercent(stats.current_funding_rate),
    maxPerTraderLamports: maxPerTrader,
    globalHeadroomLamports: maxGlobal > currentGlobal ? maxGlobal - currentGlobal : 0n,
  };
}

export function collateralHeadroom(live: LiveMarket, traderLamports: bigint): bigint {
  const perTrader = live.maxPerTraderLamports - traderLamports;
  const headroom = perTrader < live.globalHeadroomLamports ? perTrader : live.globalHeadroomLamports;
  return headroom > 0n ? headroom : 0n;
}

export async function loadLiveMarket(
  ctx: LatchPhoenixContext,
  settings: LatchSettings,
): Promise<LiveMarket> {
  const [market, assets, stats] = await Promise.all([
    ctx.phoenix.api.markets().getMarket(SOL_SYMBOL),
    ctx.phoenix.api.collateral().getAssets(),
    ctx.phoenix.api.markets().getLatestMarketStats(SOL_SYMBOL),
  ]);
  const solAsset = assets.assets.find((asset) => asset.symbol === SOL_SYMBOL);
  if (!solAsset) throw new Error("Phoenix does not list SOL collateral");
  return toLiveMarket(market, solAsset, stats, settings);
}
