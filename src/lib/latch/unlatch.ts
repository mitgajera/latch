import { totalFeeBps, worstBuyPrice, worstSellPrice } from "./quote";
import { validateMarketParams, type MarketParams } from "./market";
import { validatePosition, type Position } from "./risk";
import { LAMPORTS_PER_SOL, applyBpsCeil, divCeil } from "./units";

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

  const debt = -netUsdcMicroUsd;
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
