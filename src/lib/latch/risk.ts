import { validateMarketParams, type MarketParams } from "./market";
import { BPS, LAMPORTS_PER_SOL } from "./units";

export interface Position {
  collateralLamports: bigint;
  shortLamports: bigint;
  entryPriceMicroUsd: bigint;
  usdcBalanceMicroUsd: bigint;
}

export function validatePosition(position: Position): void {
  if (position.collateralLamports < 0n || position.shortLamports < 0n) {
    throw new RangeError("position amounts must not be negative");
  }
  if (position.entryPriceMicroUsd < 0n) throw new RangeError("entry price must not be negative");
}

// Solves w*S*P + q*(E - P) + U = q*P*m/L for P (Phoenix: maintenance margin is
// initial margin q*P/L scaled by m). U must include unsettled funding, and the
// market must be resolved for this position (resolveMarketForPosition).
// Null means no price rise can liquidate the position.
export function liquidationPriceMicroUsd(
  position: Position,
  market: MarketParams,
): bigint | null {
  validateMarketParams(market);
  validatePosition(position);
  const { collateralLamports: S, shortLamports: q, entryPriceMicroUsd: E } = position;
  const U = position.usdcBalanceMicroUsd;
  const L = market.maxLeverage;
  const m = market.maintenanceBps;
  const w = market.collateralWeightBps;

  if (q === 0n) return null;
  const valueAtZero = q * E * BPS * L + U * LAMPORTS_PER_SOL * BPS * L;
  if (valueAtZero <= 0n) return 0n;
  const denominator = q * BPS * L + q * m - w * S * L;
  if (denominator <= 0n) return null;
  return valueAtZero / denominator;
}

export function riskMultipleBps(
  position: Position,
  market: MarketParams,
  priceMicroUsd: bigint,
): bigint | null {
  if (priceMicroUsd <= 0n) throw new RangeError("price must be positive");
  const liquidation = liquidationPriceMicroUsd(position, market);
  if (liquidation === null) return null;
  return (liquidation * BPS) / priceMicroUsd;
}

export type SafetyLevel = "safe" | "watch" | "danger";

export function safetyLevel(multipleBps: bigint | null): SafetyLevel {
  if (multipleBps === null || multipleBps >= 25_000n) return "safe";
  if (multipleBps >= 15_000n) return "watch";
  return "danger";
}
