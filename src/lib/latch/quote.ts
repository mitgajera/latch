import { validateMarketParams, type MarketParams } from "./market";
import { BPS, LAMPORTS_PER_SOL, applyBpsCeil, divCeil, lamportsToMicroUsd } from "./units";

export interface LatchInput {
  lamports: bigint;
  priceMicroUsd: bigint;
  collateralHeadroomLamports?: bigint;
}

export interface LatchQuote {
  depositLamports: bigint;
  hedgedLamports: bigint;
  unhedgedLamports: bigint;
  baseLots: bigint;
  worstPriceMicroUsd: bigint;
  lockedValueMicroUsd: bigint;
  feeMicroUsd: bigint;
}

export function totalFeeBps(market: MarketParams): bigint {
  return market.takerFeeBps + market.builderFeeBps;
}

export function worstSellPrice(priceMicroUsd: bigint, slippageBps: bigint): bigint {
  return (priceMicroUsd * (BPS - slippageBps)) / BPS;
}

export function worstBuyPrice(priceMicroUsd: bigint, slippageBps: bigint): bigint {
  return divCeil(priceMicroUsd * (BPS + slippageBps), BPS);
}

export function quoteLatch(input: LatchInput, market: MarketParams): LatchQuote {
  validateMarketParams(market);
  if (input.lamports <= 0n) throw new RangeError("amount must be positive");
  if (input.priceMicroUsd <= 0n) throw new RangeError("price must be positive");

  const headroom = input.collateralHeadroomLamports;
  const depositLamports =
    headroom === undefined || input.lamports < headroom ? input.lamports : headroom;
  if (depositLamports <= 0n) throw new RangeError("no collateral capacity left");

  const baseLots = depositLamports / market.baseLotLamports;
  if (baseLots === 0n) throw new RangeError("amount is below the minimum size");

  const worstPriceMicroUsd = worstSellPrice(input.priceMicroUsd, market.slippageBps);
  if (worstPriceMicroUsd <= 0n) throw new RangeError("price too small for the slippage limit");

  const hedgedLamports = baseLots * market.baseLotLamports;
  const feeMicroUsd = applyBpsCeil(
    divCeil(hedgedLamports * input.priceMicroUsd, LAMPORTS_PER_SOL),
    totalFeeBps(market),
  );

  return {
    depositLamports,
    hedgedLamports,
    unhedgedLamports: depositLamports - hedgedLamports,
    baseLots,
    worstPriceMicroUsd,
    lockedValueMicroUsd: lamportsToMicroUsd(hedgedLamports, worstPriceMicroUsd),
    feeMicroUsd,
  };
}
