import type { MarketParams } from "./market";

export const SOL_MARKET: MarketParams = {
  baseLotLamports: 10_000_000n,
  maxLeverage: 25n,
  maintenanceBps: 5_000n,
  collateralWeightBps: 8_000n,
  takerFeeBps: 4n,
  builderFeeBps: 5n,
  conversionDiscountBps: 150n,
  slippageBps: 0n,
};

export const usd = (dollars: number): bigint => BigInt(Math.round(dollars * 100)) * 10_000n;
export const sol = (amount: number): bigint => BigInt(Math.round(amount * 1_000)) * 1_000_000n;

export const ROOM = 1_000_000_000_000n;
