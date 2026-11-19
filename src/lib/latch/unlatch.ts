import { totalFeeBps, worstBuyPrice, worstSellPrice } from "./quote";
import { validateMarketParams, type MarketParams } from "./market";
import { validatePosition, type Position } from "./risk";
import { BPS, LAMPORTS_PER_SOL, applyBpsCeil, divCeil } from "./units";

export interface UnlatchQuote {
  worstPriceMicroUsd: bigint;
  pnlMicroUsd: bigint;
  feeMicroUsd: bigint;
  netUsdcMicroUsd: bigint;
  lamportsSold: bigint;
  solReturnedLamports: bigint;
  usdcReturnedMicroUsd: bigint;
  shortfallMicroUsd: bigint;
}

export function debtMicroUsd(netUsdcMicroUsd: bigint): bigint {
  return netUsdcMicroUsd < 0n ? -netUsdcMicroUsd : 0n;
}

export interface WithdrawPlan {
  withdrawNowLamports: bigint;
  reserveLamports: bigint;
}

// After closing, Phoenix only lets SOL out while w * remainingSol * price still
// covers the USDC debt, so a reserve (plus a buffer for price moves) stays
// behind until the settlement swap clears the debt.
export function planWithdraw(
  quote: UnlatchQuote,
  collateralLamports: bigint,
  priceMicroUsd: bigint,
  market: MarketParams,
  bufferBps: bigint,
): WithdrawPlan {
  validateMarketParams(market);
  if (priceMicroUsd <= 0n) throw new RangeError("price must be positive");
  if (bufferBps < 0n) throw new RangeError("buffer must not be negative");
  if (collateralLamports < 0n) throw new RangeError("collateral must not be negative");

  const debt = debtMicroUsd(quote.netUsdcMicroUsd);
  if (debt === 0n) return { withdrawNowLamports: collateralLamports, reserveLamports: 0n };
  if (market.collateralWeightBps === 0n) {
    return { withdrawNowLamports: 0n, reserveLamports: collateralLamports };
  }

  const minimum = divCeil(
    debt * LAMPORTS_PER_SOL * BPS * (BPS + bufferBps),
    priceMicroUsd * market.collateralWeightBps * BPS,
  );
  const reserveLamports = minimum < collateralLamports ? minimum : collateralLamports;
  return { withdrawNowLamports: collateralLamports - reserveLamports, reserveLamports };
}

function shortPnlMicroUsd(shortLamports: bigint, entry: bigint, exit: bigint): bigint {
  const raw = shortLamports * (entry - exit);
  return raw >= 0n ? raw / LAMPORTS_PER_SOL : -divCeil(-raw, LAMPORTS_PER_SOL);
}

export function quoteUnlatch(
  position: Position,
  priceMicroUsd: bigint,
  accruedFundingMicroUsd: bigint,
  market: MarketParams,
): UnlatchQuote {
  validateMarketParams(market);
  validatePosition(position);
  if (priceMicroUsd <= 0n) throw new RangeError("price must be positive");

  const worstPriceMicroUsd = worstBuyPrice(priceMicroUsd, market.slippageBps);
  const pnlMicroUsd = shortPnlMicroUsd(
    position.shortLamports,
    position.entryPriceMicroUsd,
    worstPriceMicroUsd,
  );
  const feeMicroUsd = applyBpsCeil(
    divCeil(position.shortLamports * worstPriceMicroUsd, LAMPORTS_PER_SOL),
    totalFeeBps(market),
  );
  const netUsdcMicroUsd =
    position.usdcBalanceMicroUsd + pnlMicroUsd + accruedFundingMicroUsd - feeMicroUsd;

  const base = { worstPriceMicroUsd, pnlMicroUsd, feeMicroUsd, netUsdcMicroUsd };

  if (netUsdcMicroUsd >= 0n) {
    return {
      ...base,
      lamportsSold: 0n,
      solReturnedLamports: position.collateralLamports,
      usdcReturnedMicroUsd: netUsdcMicroUsd,
      shortfallMicroUsd: 0n,
    };
  }

  const debt = debtMicroUsd(netUsdcMicroUsd);
  const salePrice = worstSellPrice(priceMicroUsd, market.conversionDiscountBps);
  if (salePrice <= 0n) throw new RangeError("conversion price must be positive");
  const needed = divCeil(debt * LAMPORTS_PER_SOL, salePrice);
  const lamportsSold = needed < position.collateralLamports ? needed : position.collateralLamports;
  const covered = (lamportsSold * salePrice) / LAMPORTS_PER_SOL;

  return {
    ...base,
    lamportsSold,
    solReturnedLamports: position.collateralLamports - lamportsSold,
    usdcReturnedMicroUsd: covered > debt ? covered - debt : 0n,
    shortfallMicroUsd: covered < debt ? debt - covered : 0n,
  };
}
