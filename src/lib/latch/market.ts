export interface MarketParams {
  baseLotLamports: bigint;
  maxLeverage: bigint;
  maintenanceBps: bigint;
  collateralWeightBps: bigint;
  takerFeeBps: bigint;
  builderFeeBps: bigint;
  conversionDiscountBps: bigint;
  slippageBps: bigint;
}

export interface LeverageTier {
  upperBoundBaseLots: bigint;
  maxLeverage: bigint;
}

export interface CollateralCurve {
  minDiscountBps: bigint;
  maxDiscountBps: bigint;
  maxGlobalLamports: bigint;
}

const BPS_KEYS = [
  "maintenanceBps",
  "collateralWeightBps",
  "takerFeeBps",
  "builderFeeBps",
  "conversionDiscountBps",
  "slippageBps",
] as const;

export function validateMarketParams(params: MarketParams): void {
  if (params.baseLotLamports <= 0n) throw new RangeError("baseLotLamports must be positive");
  if (params.maxLeverage <= 0n) throw new RangeError("maxLeverage must be positive");
  for (const key of BPS_KEYS) {
    if (params[key] < 0n || params[key] > 10_000n) {
      throw new RangeError(`${key} must be between 0 and 10000`);
    }
  }
  if (params.slippageBps >= 10_000n) throw new RangeError("slippageBps must be below 10000");
}

// Mirrors Phoenix getLeverageConstant: interpolate between tiers, 1x past the last.
export function leverageForSize(tiers: readonly LeverageTier[], baseLots: bigint): bigint {
  for (let i = 0; i < tiers.length; i += 1) {
    const tier = tiers[i];
    if (baseLots > tier.upperBoundBaseLots) continue;
    if (i === 0) return tier.maxLeverage;
    const prev = tiers[i - 1];
    const span = tier.upperBoundBaseLots - prev.upperBoundBaseLots;
    if (span <= 0n || prev.maxLeverage === tier.maxLeverage) return prev.maxLeverage;
    const offset = baseLots - prev.upperBoundBaseLots;
    const delta = tier.maxLeverage - prev.maxLeverage;
    return (prev.maxLeverage * span + delta * offset) / span;
  }
  return 1n;
}

// Mirrors Phoenix marginRetainedBps: retained share falls linearly with the trader's balance.
export function collateralWeightForBalance(curve: CollateralCurve, lamports: bigint): bigint {
  const { minDiscountBps, maxDiscountBps, maxGlobalLamports } = curve;
  if (maxGlobalLamports <= 0n || minDiscountBps > maxDiscountBps || maxDiscountBps > 10_000n) {
    throw new RangeError("invalid collateral discount curve");
  }
  const upper = 10_000n - minDiscountBps;
  const lower = 10_000n - maxDiscountBps;
  const target = lamports < maxGlobalLamports ? lamports : maxGlobalLamports;
  if (target <= 0n) return upper;
  if (target === maxGlobalLamports) return lower;
  return upper - ((upper - lower) * target) / maxGlobalLamports;
}

export function resolveMarketForPosition(
  base: MarketParams,
  tiers: readonly LeverageTier[],
  curve: CollateralCurve,
  totalCollateralLamports: bigint,
  shortLamports: bigint,
): MarketParams {
  return {
    ...base,
    maxLeverage: leverageForSize(tiers, shortLamports / base.baseLotLamports),
    collateralWeightBps: collateralWeightForBalance(curve, totalCollateralLamports),
  };
}
