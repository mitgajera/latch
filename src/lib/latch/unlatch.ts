import { totalFeeBps, worstBuyPrice, worstSellPrice } from "./quote";
import { validateMarketParams, type MarketParams } from "./market";
import { liquidationPriceMicroUsd, validatePosition, type Position } from "./risk";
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

// The shares a partial unlatch may take, out of 10 000. All of it is the ordinary unlatch.
export const PARTIAL_SHARES_BPS = [2_500n, 5_000n, 7_500n] as const;

export interface PartialUnlatch {
  shareBps: bigint;
  closeBaseLots: bigint;
  closeLamports: bigint;
  worstPriceMicroUsd: bigint;
  pnlMicroUsd: bigint;
  feeMicroUsd: bigint;
  withdrawLamports: bigint;
  remaining: Position;
}

// Phoenix lets SOL out only while the account still meets its initial margin: weighted SOL plus the
// open result plus USDC at least q*P/L. Here it must clear that by `bufferBps` more.
function meetsInitialMargin(position: Position, market: MarketParams, priceMicroUsd: bigint, bufferBps: bigint): boolean {
  const { collateralLamports: S, shortLamports: q, entryPriceMicroUsd: E, usdcBalanceMicroUsd: U } = position;
  const equity = market.collateralWeightBps * S * priceMicroUsd + q * (E - priceMicroUsd) * BPS + U * LAMPORTS_PER_SOL * BPS;
  return equity * market.maxLeverage * BPS >= q * priceMicroUsd * BPS * (BPS + bufferBps);
}

function liquidatesNoSoonerThan(remaining: bigint | null, before: bigint | null): boolean {
  if (remaining === null) return true;
  return before !== null && remaining >= before;
}

// Closes `shareBps` of the latch and frees as much SOL as the rest allows: at most that share of the SOL in
// the account, and only as much as leaves the remaining latch liquidating at a price no lower than the
// whole one does now and clearing Phoenix's margin test for a withdrawal. A realized loss or fee therefore
// keeps SOL behind instead of making the rest riskier.
//
// Both checks allow for the build and the chain differing from this plan: the close is priced at the
// worse of the mark and index prices and charged twice the expected fee, the margin test must pass by
// `bufferBps` more at that price, and the SOL kept back is then grown by `bufferBps` too, as the full
// unlatch does with its reserve.
// Null when the share rounds to nothing or to all of it, or when no SOL can leave safely.
// `position.usdcBalanceMicroUsd` must already include unsettled funding.
export function planPartialUnlatch(
  position: Position,
  baseLotLamports: bigint,
  shareBps: bigint,
  prices: { markMicroUsd: bigint; indexMicroUsd: bigint },
  bufferBps: bigint,
  marketFor: (collateralLamports: bigint, shortLamports: bigint) => MarketParams,
): PartialUnlatch | null {
  validatePosition(position);
  if (baseLotLamports <= 0n) throw new RangeError("baseLotLamports must be positive");
  if (prices.markMicroUsd <= 0n || prices.indexMicroUsd <= 0n) throw new RangeError("price must be positive");
  if (bufferBps < 0n) throw new RangeError("buffer must not be negative");
  if (shareBps <= 0n || shareBps >= BPS) return null;

  const shortBaseLots = position.shortLamports / baseLotLamports;
  const closeBaseLots = (shortBaseLots * shareBps) / BPS;
  if (closeBaseLots <= 0n || closeBaseLots >= shortBaseLots) return null;
  const closeLamports = closeBaseLots * baseLotLamports;

  const market = marketFor(position.collateralLamports, position.shortLamports);
  validateMarketParams(market);
  const before = liquidationPriceMicroUsd(position, market);
  // An account Phoenix could liquidate now has nothing safe to take out.
  if (before === 0n) return null;

  // The order's price limit, from the mark price as the full unlatch sets it.
  const worstPriceMicroUsd = worstBuyPrice(prices.markMicroUsd, market.slippageBps);
  const pnlMicroUsd = shortPnlMicroUsd(closeLamports, position.entryPriceMicroUsd, worstPriceMicroUsd);
  const feeMicroUsd = applyBpsCeil(divCeil(closeLamports * worstPriceMicroUsd, LAMPORTS_PER_SOL), totalFeeBps(market));
  const shortLeft = position.shortLamports - closeLamports;
  const usdcLeft = position.usdcBalanceMicroUsd + pnlMicroUsd - feeMicroUsd;

  // The same close under worse terms, for the safety checks only.
  const higher = prices.indexMicroUsd > prices.markMicroUsd ? prices.indexMicroUsd : prices.markMicroUsd;
  const stressPriceMicroUsd = worstBuyPrice(higher, market.slippageBps);
  const stressUsdcLeft =
    position.usdcBalanceMicroUsd +
    shortPnlMicroUsd(closeLamports, position.entryPriceMicroUsd, stressPriceMicroUsd) -
    2n * applyBpsCeil(divCeil(closeLamports * stressPriceMicroUsd, LAMPORTS_PER_SOL), totalFeeBps(market));

  const remainingWith = (withdrawLamports: bigint): Position => ({
    collateralLamports: position.collateralLamports - withdrawLamports,
    shortLamports: shortLeft,
    entryPriceMicroUsd: position.entryPriceMicroUsd,
    usdcBalanceMicroUsd: usdcLeft,
  });
  const safe = (withdrawLamports: bigint) => {
    const stressed = { ...remainingWith(withdrawLamports), usdcBalanceMicroUsd: stressUsdcLeft };
    const remainingMarket = marketFor(stressed.collateralLamports, stressed.shortLamports);
    const after = liquidationPriceMicroUsd(stressed, remainingMarket);
    return liquidatesNoSoonerThan(after, before) && meetsInitialMargin(stressed, remainingMarket, stressPriceMicroUsd, bufferBps);
  };

  // The largest safe amount, found by halving: safety only falls as more SOL leaves.
  let low = 0n;
  const cap = (position.collateralLamports * closeBaseLots) / shortBaseLots;
  let high = cap;
  if (!safe(low)) return null;
  while (low < high) {
    const mid = (low + high + 1n) / 2n;
    if (safe(mid)) low = mid;
    else high = mid - 1n;
  }
  // Keep back the buffer's share more of what this part leaves behind, rounded up.
  const keptBack = divCeil((cap - low) * (BPS + bufferBps), BPS);
  low = keptBack >= cap ? 0n : cap - keptBack;
  if (low === 0n || !safe(low)) return null;

  return {
    shareBps,
    closeBaseLots,
    closeLamports,
    worstPriceMicroUsd,
    pnlMicroUsd,
    feeMicroUsd,
    withdrawLamports: low,
    remaining: remainingWith(low),
  };
}
