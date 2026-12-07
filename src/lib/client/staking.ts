import type { StakingSummary } from "./api";
import type { StakeTokenId } from "@/lib/staking/tokens";

// Staking figures for the screen. All amounts are bigint lamports or token atoms (9 decimals each).

export interface PoolRate {
  totalLamports: bigint;
  poolTokenSupply: bigint;
}

// What an unstake may give back below the token's own value when the server does not say: the market
// gap and slippage it allows by default (1% and 0.5%). Asking for this much more covers the SOL needed.
export const DEFAULT_UNSTAKE_ALLOWANCE_BPS = 150n;
// Extra SOL kept for the unstake's own fees, on top of what the latch itself needs.
export const UNSTAKE_FEE_MARGIN_LAMPORTS = 2_000_000n;

export function tokensToLamports(atoms: bigint, rate: PoolRate): bigint {
  return (atoms * rate.totalLamports) / rate.poolTokenSupply;
}

export function lamportsToTokens(lamports: bigint, rate: PoolRate): bigint {
  return (lamports * rate.poolTokenSupply) / rate.totalLamports;
}

export function poolRateOf(pool: { totalLamports: string; poolTokenSupply: string }): PoolRate {
  return { totalLamports: BigInt(pool.totalLamports), poolTokenSupply: BigInt(pool.poolTokenSupply) };
}

// The token atoms to unstake so the wallet ends with at least `shortLamports` more SOL than now, even
// at the worst price the server accepts. Null when everything held would not be enough. Never more than
// the user holds.
export function unstakeAtomsFor(shortLamports: bigint, atomsHeld: bigint, rate: PoolRate, allowanceBps = DEFAULT_UNSTAKE_ALLOWANCE_BPS): bigint | null {
  if (shortLamports <= 0n) return 0n;
  if (allowanceBps < 0n || allowanceBps >= 10_000n) return null;
  const needed = shortLamports + UNSTAKE_FEE_MARGIN_LAMPORTS;
  const atLeast = (needed * 10_000n) / (10_000n - allowanceBps) + 1n;
  const atoms = (atLeast * rate.poolTokenSupply + rate.totalLamports - 1n) / rate.totalLamports;
  if (atoms <= atomsHeld) return atoms;
  // Everything held, if that still covers it at the worst price.
  const worstAll = (tokensToLamports(atomsHeld, rate) * (10_000n - allowanceBps)) / 10_000n;
  return worstAll >= needed ? atomsHeld : null;
}

// One unstake that covers the shortfall: from the largest holding that can cover it alone, so the latch
// needs one extra approval, not several. Null when no single holding is enough.
export function unstakePlanFor(shortLamports: bigint, summary: StakingSummary): { token: StakeTokenId; symbol: string; atoms: bigint } | null {
  const held = summary.tokens
    .filter((token) => token.pool !== null && token.valueLamports !== null && BigInt(token.atoms) > 0n)
    .sort((a, b) => (BigInt(b.valueLamports!) > BigInt(a.valueLamports!) ? 1 : BigInt(b.valueLamports!) < BigInt(a.valueLamports!) ? -1 : 0));
  for (const token of held) {
    const atoms = unstakeAtomsFor(shortLamports, BigInt(token.atoms), poolRateOf(token.pool!), BigInt(summary.unstakeAllowanceBps));
    if (atoms !== null) return { token: token.id, symbol: token.symbol, atoms };
  }
  return null;
}
